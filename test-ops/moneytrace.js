'use strict';
// تتبّع الفلوس: أي مبلغ داخل أو خارج لازم يتحدد له **خزنة أو مصدر** (خزنة نقدية، حساب بنكي، إنستاباي، محفظة...) و**رقم مرجعي أو أمارة** (رقم إيصال أو وصف الإثبات).
// بيتطبّق على: تحصيل العملاء وسداد الموردين (الحسابات)، وعهد الشركة (المورد فقط / العميل فقط)، وسداد الضرايب، والمدفوع للوكلاء، والمصروفات عند الاعتماد.
// الإجباري إعداد (require_money_trace، شغّال افتراضياً) ويتطبّق على اللي بيتسجّل من دلوقتي. القديم ما بيتعدّلش، بيظهر في مراجعة "غير المتتبَّع" عشان الحسابات تكمّله.
const D = require('./db'); const M = require('./meta');
const curOf = (v) => { const s = String(v ?? '').trim(); return s || M.BASE_CUR; };   // الفاضي = جنيه

const MSG_T = 'كل فلوس داخلة أو خارجة لازم تتحدد لها خزنة أو مصدر (اختر الخزنة).';
const MSG_R = 'لازم رقم مرجعي أو أمارة (رقم الإيصال أو وصف الإثبات).';
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const N = (v) => +v || 0;
// الإلزام شغّال لما الإعداد مفتوح **وفيه خزنة شغّالة واحدة على الأقل**: من غير خزائن معرّفة ما نقفلش شغل الحسابات (أول نشر)، وبمجرد ما تعمل أول خزنة بيبدأ.
const enabled = () => D.getSettings().require_money_trace !== false && !!D.db.prepare("SELECT 1 FROM treasuries WHERE COALESCE(active,'نعم') != 'لا' LIMIT 1").get();

// kind: ledger | custody | tax | expense | payout. row: الحقول (treasury, ref_no / doc_no, evidence)
// عملة الحركة: القيد المربوط بنقلة بياخد عملة حساب الطرف عليها، وغيره عملته المكتوبة (الفاضي = جنيه). المصروف والمدفوع للوكيل بالجنيه.
function rowCur(kind, row) {
  try { if (kind === 'ledger' || kind === 'custody') { const o = row.operation ? require('./compute').computeAll().maps.ops.get(row.operation) : null; if (o) { if (kind === 'custody') return curOf(row.side === 'المورد فقط' ? o.s_cur : o.c_cur); return curOf(['تحصيل من عميل'].includes(row.type) ? o.c_cur : o.s_cur); } }
    if (kind === 'ledger' || kind === 'tax' || kind === 'expense' || kind === 'payout') return curOf(row.currency); } catch { /* */ }
  return M.BASE_CUR;
}
function enforce(kind, row, bad) {
  if (!enabled()) return;
  const t = clip(row.treasury, 20); if (!t) throw bad(MSG_T);
  const tr = D.getRow('treasuries', t); if (!tr) throw bad('الخزنة دي مش موجودة.'); if (tr.active === 'لا') throw bad('الخزنة دي متوقفة. اختر خزنة شغالة.');
  const mc = rowCur(kind, row); if (curOf(tr.currency) !== mc) throw bad(`الخزنة دي بعملة (${curOf(tr.currency)}) والحركة بعملة (${mc}). اختر خزنة بنفس العملة.`);
  const ref = kind === 'custody' ? row.doc_no : row.ref_no; if (!clip(ref, 80) && !clip(row.evidence, 200)) throw bad(MSG_R);
}

// كل حركة فلوس (بالجنيه) بشكل موحّد. dir: in = داخل للشركة، out = خارج منها.
function moves(R) {
  const BASE = M.BASE_CUR; const out = [];
  for (const l of R.ledger || []) { if (l._void) continue; const cur = l.cur || BASE; if (l.type === 'تحصيل من عميل') out.push({ cur, kind: 'ledger', code: l.code, date: l.date, dir: 'in', amount: N(l.total), treasury: l.treasury || null, ref: l.ref_no || '', evidence: l.evidence || '', label: 'تحصيل من ' + (l.party_name || l.party || '') });
    else if (l.type === 'سداد لمورد') out.push({ cur, kind: 'ledger', code: l.code, date: l.date, dir: 'out', amount: N(l.total), treasury: l.treasury || null, ref: l.ref_no || '', evidence: l.evidence || '', label: 'سداد لـ ' + (l.party_name || l.party || '') }); }
  for (const x of R.custody || []) { if (x.state !== 'سارية') continue; const cur = x.cur || BASE; if (x.side === 'المورد فقط') out.push({ cur, kind: 'custody', code: x.code, date: x.date, dir: 'out', amount: N(x.amount), treasury: x.treasury || null, ref: x.doc_no || '', evidence: x.evidence || '', label: 'عهدة على النقلة ' + (x.operation || '') });
    else if (x.side === 'العميل فقط') out.push({ cur, kind: 'custody', code: x.code, date: x.date, dir: 'in', amount: N(x.amount), treasury: x.treasury || null, ref: x.doc_no || '', evidence: x.evidence || '', label: 'مقدم من العميل على النقلة ' + (x.operation || '') }); }
  for (const x of R.tax_payments || []) { if (x.void === 'نعم') continue; out.push({ cur: x.cur || curOf(x.currency), kind: 'tax', code: x.code, date: x.date, dir: 'out', amount: N(x.amount), treasury: x.treasury || null, ref: x.ref_no || '', evidence: x.evidence || '', label: 'سداد ضريبة ' + (x.kind || '') + ' ' + (x.period || '') }); }
  for (const x of R.expenses || []) { if (x.status !== 'معتمد') continue; out.push({ cur: curOf(x.currency), kind: 'expense', code: x.code, date: x.date, dir: 'out', amount: N(x.amount), treasury: x.treasury || null, ref: x.ref_no || '', evidence: x.evidence || '', label: 'مصروف: ' + (x.category || '') + (x.payee ? ' — ' + x.payee : '') }); }
  for (const x of D.db.prepare('SELECT * FROM agent_payouts').all()) out.push({ cur: curOf(x.currency), kind: 'payout', code: 'AP-' + x.id, date: x.date, dir: 'out', amount: N(x.amount), treasury: x.treasury || null, ref: x.ref_no || '', evidence: x.evidence || '', label: 'مدفوع للوكيل ' + x.agent });
  for (const x of D.db.prepare('SELECT * FROM fx_exchanges WHERE void=0').all()) { out.push({ cur: x.cur_out, kind: 'exchange', code: 'FX-' + x.id, date: x.date, dir: 'out', amount: N(x.amount_out), treasury: x.from_treasury, ref: x.ref_no || '', evidence: x.evidence || '', label: `صرف/تحويل إلى ${x.to_treasury}` }); out.push({ cur: x.cur_in, kind: 'exchange', code: 'FX-' + x.id, date: x.date, dir: 'in', amount: N(x.amount_in), treasury: x.to_treasury, ref: x.ref_no || '', evidence: x.evidence || '', label: `صرف/تحويل من ${x.from_treasury}` }); }
  return out;
}
// هل الحركة (قبل أو بعد التعديل) متتبَّعة؟ بنمنع إن حركة متتبَّعة ترجع غير متتبَّعة بتعديل (الخزنة والمرجع ما بيتشالوش)
const rowTraced = (kind, row) => !!clip(row.treasury, 20) && !!(clip(kind === 'custody' ? row.doc_no : row.ref_no, 80) || clip(row.evidence, 200));
const traced = (m) => !!m.treasury && !!(clip(m.ref, 80) || clip(m.evidence, 200));
const trCur = (R, code) => { const t = (R.treasuries || []).find(x => x.code === code); return t ? curOf(t.currency) : null; };

function summary(c) {
  const R = c.R; const mv = moves(R); const trs = (R.treasuries || []).map(t => ({ code: t.code, name: t.name, kind: t.kind, currency: curOf(t.currency), active: t.active !== 'لا', opening_balance: N(t.opening_balance), in_total: t.in_total || 0, out_total: t.out_total || 0, balance: t.balance ?? N(t.opening_balance), move_count: t.move_count || 0, last_move: t.last_move || null }));
  // حركة بخزنة بعملة غير عملتها (تعديل قديم) = غير متتبَّعة لحد ما تتصلّح
  const mism = (m) => !!m.treasury && trCur(R, m.treasury) !== null && trCur(R, m.treasury) !== curOf(m.cur);
  const bad = mv.filter(m => !traced(m) || mism(m)); const by = {}; const byCur = {};
  for (const m of bad) { const x = by[m.kind] || (by[m.kind] = { count: 0, amounts: {}, no_treasury: 0, no_ref: 0, wrong_currency: 0 }); x.count++; x.amounts[curOf(m.cur)] = r2((x.amounts[curOf(m.cur)] || 0) + m.amount); if (!m.treasury) x.no_treasury++; else if (mism(m)) x.wrong_currency++; else x.no_ref++; byCur[curOf(m.cur)] = r2((byCur[curOf(m.cur)] || 0) + m.amount); }
  const totals = {}; for (const t of trs.filter(x => x.active)) totals[t.currency] = r2((totals[t.currency] || 0) + t.balance);
  return { base_currency: M.BASE_CUR, enforced: enabled(), setting_on: D.getSettings().require_money_trace !== false, has_treasury: trs.some(t => t.active), treasuries: trs, totals_by_currency: totals,
    untraced: { count: bad.length, amounts: byCur, by_kind: by, latest: bad.sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 50).map(m => Object.assign({}, m, { wrong_currency: mism(m) })) }, total_moves: mv.length };
}

async function route({ req, url, p, method, u, send, res, forbid, nf, bad, readBody }) {
  if (p[0] !== 'money-trace') return false; if (!M.FINANCE.includes(u.role)) throw forbid('للحسابات والإدارة'); const K = require('./compute');
  if (method === 'GET' && p[1] === 'summary') return send(res, 200, summary(K.computeAll())), true;
  if (method === 'GET' && p[1] === 'moves') { const c = K.computeAll(); const code = url.searchParams.get('treasury'); const unt = url.searchParams.get('untraced') === '1'; const rows = moves(c.R).filter(m => (!code || m.treasury === code) && (!unt || !traced(m))).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 500); return send(res, 200, { moves: rows }), true; }
  if (method === 'GET' && p[1] === 'exchanges') return send(res, 200, { exchanges: D.db.prepare('SELECT * FROM fx_exchanges ORDER BY id DESC LIMIT 300').all().map(x => ({ id: x.id, code: 'FX-' + x.id, date: x.date, from_treasury: x.from_treasury, to_treasury: x.to_treasury, amount_out: x.amount_out, cur_out: x.cur_out, amount_in: x.amount_in, cur_in: x.cur_in, rate: x.rate, ref_no: x.ref_no || '', evidence: x.evidence || '', note: x.note || '', by: x.by_user, void: !!x.void, void_reason: x.void_reason || '' })) }), true;
  if (method === 'POST' && p[1] === 'exchange') {   // صرف عملة أو تحويل بين خزنتين: بيخرج من خزنة ويدخل التانية، كل واحدة بعملتها
    if (!['admin', 'accountant'].includes(u.role)) throw forbid('تسجيل الصرف والتحويل للحسابات');
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-09: التحويل/الصرف بيمشي على نفس تصريح المدفوعات (تصريح ممنوح + TOTP)
    const b = await readBody(req); const fromT = D.getRow('treasuries', clip(b.from, 20)), toT = D.getRow('treasuries', clip(b.to, 20)); if (!fromT || !toT) throw nf('الخزنة غير موجودة'); if (fromT.code === toT.code) throw bad('اختر خزنتين مختلفتين.');
    for (const t of [fromT, toT]) if (t.active === 'لا') throw bad('خزنة متوقفة: ' + t.name); const out_ = +b.amount_out, in_ = +b.amount_in; if (!(out_ > 0 && out_ < 1e10) || !(in_ > 0 && in_ < 1e10)) throw bad('اكتب المبلغ الخارج والمبلغ الداخل.');
    const co = curOf(fromT.currency), ci = curOf(toT.currency); if (co === ci && Math.abs(out_ - in_) > 0.005) throw bad('التحويل بين خزنتين بنفس العملة لازم المبلغ الخارج يساوي الداخل.');
    if (enabled() && !clip(b.ref_no, 80) && !clip(b.evidence, 200)) throw bad(MSG_R); const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date || '')) ? b.date : K.todayISO(); const id = Number(D.db.prepare('INSERT INTO fx_exchanges(date,from_treasury,to_treasury,amount_out,cur_out,amount_in,cur_in,rate,ref_no,evidence,note,by_user,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(date, fromT.code, toT.code, r2(out_), co, r2(in_), ci, co === ci ? 1 : Math.round(in_ / out_ * 1e6) / 1e6, clip(b.ref_no, 80) || null, clip(b.evidence, 200) || null, clip(b.note, 200) || null, u.username, new Date().toISOString()).lastInsertRowid);
    D.audit(u.username, 'fx_exchange', 'treasuries', 'FX-' + id, { from: fromT.code, to: toT.code, out: r2(out_), cur_out: co, in: r2(in_), cur_in: ci }); D.bump(); return send(res, 200, { id, code: 'FX-' + id, rate: co === ci ? 1 : Math.round(in_ / out_ * 1e6) / 1e6 }), true; }
  if (method === 'POST' && p[1] === 'exchanges' && p[2] && p[3] === 'void') { if (!require('./scope').moneyBoss(u)) throw forbid('إلغاء الصرف لمدير الحسابات ومدير النظام'); const b = await readBody(req); const x = D.db.prepare('SELECT * FROM fx_exchanges WHERE id=?').get(+p[2]); if (!x) throw nf('الحركة غير موجودة'); if (x.void) throw bad('الحركة ملغاة بالفعل'); const why = clip(b.reason, 200); if (why.length < 3) throw bad('اكتب سبب الإلغاء');
    D.db.prepare('UPDATE fx_exchanges SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=?').run(why, u.username, new Date().toISOString(), x.id); D.audit(u.username, 'fx_exchange_void', 'treasuries', 'FX-' + x.id, { reason: why }); D.bump(); return send(res, 200, { ok: true }), true; }
  throw nf();
}
module.exports = { enforce, moves, traced, rowTraced, summary, route, enabled };
