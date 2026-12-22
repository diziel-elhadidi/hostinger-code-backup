'use strict';
// حساب ضريبة القيمة المضافة: الأسعار دائماً قبل الضريبة، والضريبة اختيارية على كل فاتورة وبتدخل الحسابات بتأكيد الحسابات فقط (c_vat على النقلة، vat على فاتورة الإيجار).
//   كل ضريبة مؤكدة تُجمع هنا (مستحقة للمصلحة)، وكل سداد للمصلحة سجل في tax_payments يُخصم منها. لا بيانات جديدة غير السداد: الباقي مشتق من الفواتير نفسها.
//   GET  /api/tax                          الحساب: الإجماليات، الشهور، الحركات، والفواتير النهائية التي تنتظر تأكيد المحاسب على الضريبة
//   POST /api/tax_payments                 { date, period: 'YYYY-MM', amount, method, ref_no?, notes? }   (المسار العام)
//   POST /api/tax_payments/<code>/void     { reason }
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const SC = require('./scope');
const { N, round2, blank } = K; const who = (u) => u.name || u.username;

// كل الضريبة المؤكدة (من النقلات، فواتير الإيجار، والمستحقات اليدوية) وكل السداد
function items(c) {
  const out = []; const par = c.maps.par; const name = (code) => (par.get(code) || {}).name || '';
  for (const o of c.R.operations) { if (!o._due || blank(o.c_rate)) continue;
    if (o._periodic) { for (const b of o._bills) if (N(b.c_vat) !== 0) out.push({ cur: o.c_cur, date: b.vat_at || b.date, ref: b.code, kind: 'فاتورة إيجار', operation: o.code, party: o.client, party_name: name(o.client), base: b.c_total, rate: o.c_vat_rate, vat: b.c_vat });
      if (N(o._xcv) !== 0) out.push({ cur: o.c_cur, date: o.c_vat_at || o.start_date, ref: o.code, kind: 'نقلة', operation: o.code, party: o.client, party_name: name(o.client), base: o._xc, rate: o.c_vat_rate, vat: o._xcv }); }
    else if (N(o.c_vat_amt) !== 0) out.push({ cur: o.c_cur, date: o.c_vat_at || o.start_date, ref: o.code, kind: 'نقلة', operation: o.code, party: o.client, party_name: name(o.client), base: o.client_price, rate: o.c_vat_rate, vat: o.c_vat_amt });
    if (o._kx && N(o.k_vat_amt) !== 0) out.push({ cur: o.k_cur, date: o.c_vat_at || o.start_date, ref: o.code, kind: 'عمولة', operation: o.code, party: o.client, party_name: name(o.client), base: o.commission_amt, rate: o.c_vat_rate, vat: o.k_vat_amt }); }
  for (const r of c.R.ledger) { if (r._void || r.merged || r.type !== 'فاتورة عميل' || N(r.vat) === 0) continue; /* 2026-12-09 (J2): الضريبة السالبة (إشعار دائن) تخصم من المستحق */ out.push({ cur: r.cur, date: r.date, ref: r.code, kind: 'مستحق يدوي', operation: r.operation || null, party: r.party, party_name: name(r.party), base: r.net, rate: r.vat_rate, vat: r.vat }); }
  return out;
}
function account(curArg) {
  const c = K.computeAll(); const allIts = items(c); const pcur = (x) => K.curOf(x.currency); const livePays = (c.R.tax_payments || []).filter(x => !x._void); const counted = (xs) => xs.filter(x => x.review !== 'مرفوض' && x.review !== 'بانتظار الاعتماد');   // p57: السداد ما يخصمش من المستحق غير بعد الاعتماد
  const curs = [...new Set([K.BASE, ...allIts.map(x => x.cur), ...livePays.map(pcur), ...c.R.ledger.filter(r => !r._void && r._wht).map(r => r.cur)])]; const cur = curs.includes(curArg) ? curArg : K.BASE;
  const its = allIts.filter(x => x.cur === cur).sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.ref).localeCompare(String(a.ref)));
  const allPays = livePays.filter(x => pcur(x) === cur); const kindOf = (x) => x.kind || M.TAX_VAT; const pays = allPays.filter(x => kindOf(x) === M.TAX_VAT); const months = new Map(); const mo = (k) => months.get(k) || months.set(k, { period: k, base: 0, vat: 0, paid: 0, n: 0 }).get(k);
  for (const x of its) { const m = mo(String(x.date || c.today).slice(0, 7)); m.base = round2(m.base + N(x.base)); m.vat = round2(m.vat + N(x.vat)); m.n++; }
  for (const p of counted(pays)) { const m = mo(p.period); m.paid = round2(m.paid + N(p.amount)); }
  const vat = round2(its.reduce((a, x) => a + N(x.vat), 0)), paid = round2(counted(pays).reduce((a, x) => a + N(x.amount), 0)), pending = round2(pays.filter(x => x._wait).reduce((a, x) => a + N(x.amount), 0));
  // 2026-12-22 (UJ-TAX-01): الضريبة بقت محسوبة افتراضيًا (١٤٪ على الإجمالي)، فالقايمة دي مابقتش «ضريبة لم تُحدد» —
  // بقت «بانتظار تأكيد المحاسب» (c_vat فاضي): نقلات سُلّمت ولا تزال مفتوحة، وفواتير إيجار معتمدة على نقلات مفتوحة
  const open = [];
  for (const o of c.R.operations) { if (!o._due || blank(o.c_rate) || o.status === 'مقفلة مالياً' || o.c_cur !== cur) continue;
    if (o._periodic) { for (const b of o._bills) if (blank(b.vat)) open.push({ ref: b.code, kind: 'فاتورة إيجار', operation: o.code, party_name: o.client_name, date: b.date, base: b.c_total, would: K.mul(b.c_total, o.c_vat_rate), state: 'بانتظار تأكيد المحاسب' }); }
    else if (o.status === 'تم التسليم' && blank(o.c_vat) && !o._qty_need) open.push({ ref: o.code, kind: 'نقلة', operation: o.code, party_name: o.client_name, date: o.delivery_date || o.start_date, base: o.client_price, would: K.mul(o.client_price, o.c_vat_rate), state: 'بانتظار تأكيد المحاسب' }); }
  const payRow = (p) => ({ code: p.code, date: p.date, period: p.period, amount: p.amount, method: p.method || '', ref_no: p.ref_no || '', notes: p.notes || '', review: p.review || '', review_by: p.review_by || '' }); const byDate = (a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id;
  // 2026-12-21 (قرار محمد): ضريبة المدخلات من فواتير الموردين (نصيب العربية + الوكيل) — وصافي الالتزام = مخرجات − مدخلات.
  //   ضريبة قسط التأمين سطر منفصل مسمّى ومش محسوب في الصافي لحد ما محمد يقرر.
  const insVat = round2(its.filter(x => x.kind === 'تأمين').reduce((a, x) => a + N(x.vat), 0));
  const inputVat = round2(c.R.operations.reduce((a, o) => a + (o._due && !blank(o.c_rate) && o.c_cur === cur ? N(o.s_vat_amt) : 0), 0));
  const netDue = round2(vat - inputVat);
  return { currency: cur, currencies: curs, wht_out: wht(c, M.WHT_S, counted(allPays.filter(x => kindOf(x) === M.TAX_WHT)), payRow, byDate, cur), wht_in: wht(c, M.WHT_C, counted(allPays.filter(x => kindOf(x) === M.TAX_SETTLE)), payRow, byDate, cur), wht_rates: { client: N(c.S.wht_client_rate), supplier: N(c.S.wht_supplier_rate) },
    rate: N(c.S.vat_rate), totals: { vat, input_vat: inputVat, net_due: netDue, ins_vat: insVat, ins_vat_counted: false, paid, pending, balance: round2(netDue - paid), invoices: its.length }, months: [...months.values()].map(m => Object.assign(m, { remaining: round2(m.vat - m.paid) })).sort((a, b) => b.period.localeCompare(a.period)),
    items: its.slice(0, 500), payments: pays.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id).map(p => ({ code: p.code, date: p.date, period: p.period, amount: p.amount, method: p.method, ref_no: p.ref_no || '', notes: p.notes || '', review: p.review || '', review_by: p.review_by || '' })), open: open.slice(0, 200) };
}
// ضريبة الخصم والتحصيل: كل قيد خصم ضريبي في الحسابات (type) مجمّع بالربع، وما اتسدد أو اتسوّى منه (rows). للموردين: مستحق علينا للمصلحة. للعملاء: رصيد لنا عند المصلحة
const quarter = (d) => { const s = String(d || ''); return /^\d{4}-\d{2}/.test(s) ? `${s.slice(0, 4)}-Q${Math.ceil(+s.slice(5, 7) / 3)}` : ''; };
function wht(c, type, rows, payRow, byDate, cur) {
  const par = c.maps.par; const out = type === M.WHT_S; const its = c.R.ledger.filter(r => !r._void && r.type === type && r.cur === cur).sort(byDate).map(r => { const p = par.get(r.party) || {}; return { code: r.code, date: r.date, period: quarter(r.date), party: r.party, party_name: p.name || '', tax_no: p.tax_no || '', national_id: p.national_id || '', operation: r.operation || null, base: r.wht_base ?? null, rate: r.wht_rate ?? null, amount: N(r.total), doc_no: r.doc_no || '', notes: r.notes || '' }; });
  const ps = new Map(); const pk = (k) => ps.get(k) || ps.set(k, { period: k, base: 0, tax: 0, paid: 0, n: 0 }).get(k);
  for (const x of its) { const m = pk(out ? x.period : x.period.slice(0, 4)); m.base = round2(m.base + N(x.base)); m.tax = round2(m.tax + x.amount); m.n++; }
  for (const p of rows) { const m = pk(p.period); m.paid = round2(m.paid + N(p.amount)); }
  const tax = round2(its.reduce((a, x) => a + x.amount, 0)), paid = round2(rows.reduce((a, x) => a + N(x.amount), 0));
  return { totals: { tax, paid, balance: round2(tax - paid), n: its.length }, periods: [...ps.values()].map(m => Object.assign(m, { remaining: round2(m.tax - m.paid) })).sort((a, b) => b.period.localeCompare(a.period)), items: its.slice(0, 500), payments: rows.slice().sort(byDate).map(payRow) };
}
// قواعد سداد الضرايب (تُستدعى من prepare في server.js)
function rules(e, out, full, existing, u, bad) {
  if (e !== 'tax_payments') return;
  if (existing && existing.void === 'نعم') throw bad('السداد ملغى ولا يُعدَّل');
  if (existing && existing.review === 'معتمد') throw bad('السداد معتمد ولا يُعدَّل. ارفضه أو الغِه بقيد عكسي بسبب.');
  if (!existing) out.review = 'بانتظار الاعتماد';   // p57: سداد الضرايب يتحول لبانتظار الاعتماد
  if (!(+full.amount > 0)) throw bad('المبلغ لازم يكون أكبر من صفر');
  const kind = full.kind || M.TAX_VAT; const per = String(full.period || '');
  if (kind === M.TAX_VAT) { if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(per)) throw bad('عن شهر: اكتبه بالشكل سنة-شهر (مثال 2026-10)'); }
  else if (kind === M.TAX_WHT) { if (!/^\d{4}-Q[1-4]$/.test(per)) throw bad('الفترة: اكتبها بالشكل سنة-ربع (مثال 2026-Q4)'); }
  else if (kind === M.TAX_SETTLE) { if (!/^\d{4}$/.test(per)) throw bad('الفترة: اكتب السنة (مثال 2026)'); if (full.method) throw bad('التسوية قيد غير نقدي: سيب طريقة الدفع فاضية'); }
  else throw bad('نوع الضريبة غير صحيح');
  if (kind !== M.TAX_SETTLE && !full.method) throw bad('اختر طريقة الدفع');
  // ما يتسددش أو يتسوّاش أكتر من الرصيد المفتوح للنوع ده (غير القيمة المضافة: ممكن تتسدد مقدماً مع الإقرار)
  if (kind !== M.TAX_VAT) { /* J1 */ const _selfC = (existing && existing.review !== 'مرفوض' && existing.review !== 'بانتظار الاعتماد') ? N(existing.amount) : 0; const a = account(K.curOf(full.currency)); const w = kind === M.TAX_WHT ? a.wht_out : a.wht_in; if (+full.amount > w.totals.balance + _selfC + 0.005) throw bad(kind === M.TAX_WHT ? `المبلغ أكبر من ضريبة الخصم المستحقة للمصلحة (${w.totals.balance})` : `المبلغ أكبر من رصيد الضرائب المخصومة من العملاء (${w.totals.balance})`); }
}
// بند ٤٣٣ — قرار محمد (١٨ ديسمبر ٢٠٢٦) بالنص: «الضرائب تشتغل على القوانين المنشورة والمطبقة حاليًا».
// يعني مفتاح التقارير المالية المؤقت (ساعة) **مش بيحكم الضرائب**: شاشة الضرائب بتشتغل بقواعدها العادية (دور مالي فقط)،
// ومفيش requireActive هنا بقصد. لو حد رجّعها، يبقى خالف قرار محمد — والحسابات الضريبية نفسها ما تتغيّرش.
async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] === 'tax' && !p[1] && method === 'GET') { if (!M.FINANCE.includes(u.role)) throw forbid('حساب الضريبة للإدارة والحسابات فقط');    // بند 433: على بيئة التيست بس، محتاج مفتاح مؤقت (ساعة) مفعّل
 return send(res, 200, Object.assign(account(url ? url.searchParams.get('cur') : null), { can: { pay: M.entities.tax_payments.create.includes(u.role), void: SC.moneyBoss(u), approve: SC.moneyBoss(u), confirm: M.MONEY.includes(u.role) } })), true; }
  if (p[0] === 'tax_payments' && p[1] && ['approve', 'reject'].includes(p[2]) && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!SC.moneyBoss(u)) throw forbid('اعتماد سداد الضريبة لمدير الحسابات ومدير النظام فقط'); const c0 = K.computeAll(); const y = (c0.R.tax_payments || []).find(r => r.code === p[1]); if (!y) throw nf(); if (y._void) throw bad('السداد ملغى'); if (y.review !== 'بانتظار الاعتماد') throw bad('السداد ليس بانتظار اعتماد');
    if (String(y.created_by || '') === u.username) throw forbid('السداد الذي سجّلته بنفسك يجب أن يعتمده شخص آخر (فصل الصلاحيات).');
    const b0 = await readBody(req); const nt = String(b0.note || b0.reason || '').trim().slice(0, 300); if (p[2] === 'reject' && nt.length < 3) throw bad('اكتب سبب الرفض');
    const okv = p[2] === 'approve';
    D.tx(() => { D.update('tax_payments', y.code, { review: okv ? 'معتمد' : 'مرفوض', review_by: who(u), review_at: K.todayISO(), review_note: okv ? null : nt }, u.username); D.audit(u.username, okv ? 'tax_approve' : 'tax_reject', 'tax_payments', y.code, { amount: y.amount, period: y.period, kind: y.kind || null, note: okv ? null : nt }); });
    return send(res, 200, { ok: true }), true;
  }
  if (p[0] === 'tax_payments' && p[1] && p[2] === 'void' && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!SC.moneyBoss(u)) throw forbid('إلغاء سداد الضريبة لمدير الحسابات ومدير النظام فقط'); const c = K.computeAll(); const x = (c.R.tax_payments || []).find(r => r.code === p[1]); if (!x) throw nf(); if (x._void) throw bad('السداد ملغى بالفعل'); if (x.review !== 'معتمد') throw bad('السداد لا يزال بانتظار الاعتماد: ارفضه بدلًا من إلغائه');
    const b = await readBody(req); const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (!reason) throw bad('اكتب سبب الإلغاء');
    D.tx(() => { D.update('tax_payments', x.code, { void: 'نعم', void_reason: reason, void_by: who(u), void_at: K.todayISO() }, u.username); D.audit(u.username, 'void', 'tax_payments', x.code, { reason, amount: x.amount, period: x.period }); });
    return send(res, 200, { ok: true }), true;
  }
  return false;
}
module.exports = { account, items, rules, route };
