'use strict';
// المطابقة البنكية: حسابات بنكية + كشوف مستوردة + مطابقة آلية/يدوية + قيد تسوية.
// كله إضافة: مفيش أي تغيير على جداول أو مسارات قائمة. القيد اليدوي بيتعمل عبر gl.js نفسه.
const D = require('./db'); const K = require('./compute'); const M = require('./meta');
const GL = require('./gl');

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const BASE = M.BASE_CUR;
const WRITE_ROLES = ['admin', 'accountant', 'fin_mgr'];
const READ_ROLES = ['admin', 'executive', 'accountant', 'fin_mgr'];
const nowISO = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const err = (code, m) => { const e = new Error(m); e.status = code; return e; };
const logAct = (action, entity, id, extra) => { try { require('./actionlog').log(Object.assign({ action, entity, entity_id: id || null, surface: 'system' }, extra || {})); } catch (x) { console.error('bank.alog', x.message); } };
// موجة ١: اتسمّى lineRef — كان بيتعارض مع باراميتر settle/setMatch/unmatch المسمّى lineId فبيرمي TypeError بعد نجاح العملية
const lineRef = (l) => (l && (l.ref || ('bsl:' + l.id))) || null;

let _ready = false;
function ensure() {
  if (_ready) return;
  const db = D.db;
  db.prepare("CREATE TABLE IF NOT EXISTS bank_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, label TEXT, bank TEXT, account_no TEXT, iban TEXT, currency TEXT, gl_account TEXT, opening_balance REAL DEFAULT 0, opening_date TEXT, transfer_account_id INTEGER, active INTEGER NOT NULL DEFAULT 1, is_test INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT)").run();
  db.prepare("CREATE TABLE IF NOT EXISTS bank_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, period_from TEXT, period_to TEXT, opening REAL DEFAULT 0, closing REAL DEFAULT 0, file_name TEXT, status TEXT NOT NULL DEFAULT 'open', imported_by TEXT, imported_at TEXT, is_test INTEGER NOT NULL DEFAULT 0)").run();
  db.prepare("CREATE TABLE IF NOT EXISTS bank_statement_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, statement_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0, value_date TEXT, description TEXT, ref TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, balance REAL, match_status TEXT NOT NULL DEFAULT 'unmatched', match_type TEXT, matched_kind TEXT, matched_ref TEXT, matched_amount REAL, matched_by TEXT, matched_at TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0)").run();
  db.prepare('CREATE INDEX IF NOT EXISTS bsl_stmt ON bank_statement_lines(statement_id)').run();
  _ready = true;
}

// ---------- حركات النظام المرشحة للمطابقة (النقدية والبنك) ----------
function cashMovements(opts) {
  const showTest = !!(opts && opts.showTest);
  const out = [];
  // ١) تحصيلات الفواتير
  try {
    for (const p of D.db.prepare('SELECT * FROM invoice_payments').all()) {
      out.push({ kind: 'invoice_payment', ref: 'IP-' + p.id, date: String(p.at || '').slice(0, 10), amount: r2(p.amount), dir: 'in', method: p.method || '', label: 'تحصيل فاتورة ' + (p.invoice_no || '') + (p.reference ? ' — ' + p.reference : ''), cur: p.currency || BASE, reference: p.reference || '' });
    }
  } catch (e) { }
  // ٢) حركات الحسابات (تحصيل/سداد) من الدفتر المشتق
  try {
    const c = K.computeAll(); const R = (opts && opts.showTest) ? c.R : K.dropTest(c.R);
    for (const r of (R.ledger || [])) {
      if (r._void || r.merged) continue;
      const isIn = r.type === 'تحصيل من عميل';
      out.push({ kind: 'ledger', ref: r.code, date: r.date, amount: r2(r.total), dir: isIn ? 'in' : 'out', method: r.method || '', label: r.type + ' — ' + (r.party || ''), cur: r.cur || BASE, reference: '' });
    }
    for (const x of (R.tax_payments || [])) { if (x._void) continue; out.push({ kind: 'ledger', ref: x.code, date: x.date, amount: r2(x.amount), dir: 'out', method: x.method || '', label: 'سداد ضريبة ' + (x.period || ''), cur: K.curOf(x.currency), reference: x.ref_no || '' }); }
    for (const x of (R.expenses || [])) { if (x.status !== 'معتمد') continue; out.push({ kind: 'ledger', ref: x.code, date: x.date, amount: r2(x.amount), dir: 'out', method: x.method || '', label: 'مصروف ' + (x.category || ''), cur: BASE, reference: '' }); }
  } catch (e) { }
  // ٣) القيود اليدوية المرحّلة اللي بتلمس حساب بنكي/نقدي
  try {
    const cashCodes = new Set(D.db.prepare("SELECT code FROM gl_accounts WHERE is_bank=1 OR name LIKE 'النقدية%'").all().map((a) => a.code));
    const sql = "SELECT e.* FROM gl_entries e WHERE e.status='posted'" + (showTest ? '' : ' AND coalesce(e.is_test,0)=0');
    for (const e of D.db.prepare(sql).all()) {
      const ls = D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=?').all(e.id);
      const cash = ls.filter((l) => cashCodes.has(l.account_code));
      if (!cash.length) continue;
      const net = r2(cash.reduce((a, l) => a + N(l.debit) - N(l.credit), 0));
      if (!net) continue;
      out.push({ kind: 'gl_entry', ref: e.no, date: e.entry_date, amount: r2(Math.abs(net)), dir: net > 0 ? 'in' : 'out', method: '', label: 'قيد يدوي — ' + (e.memo || ''), cur: e.currency || BASE, reference: '' });
    }
  } catch (e) { }
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function matchedRefs() {
  const s = new Set();
  for (const l of D.db.prepare("SELECT matched_kind, matched_ref FROM bank_statement_lines WHERE matched_ref IS NOT NULL AND match_status='matched'").all()) s.add(l.matched_kind + '|' + l.matched_ref);
  return s;
}

function daysDiff(a, b) {
  if (!a || !b) return 999;
  const t = (x) => Date.parse(String(x).slice(0, 10) + 'T00:00:00Z');
  return Math.abs(Math.round((t(a) - t(b)) / 86400000));
}

function autoMatch(statementId, u) {
  ensure();
  const st = D.db.prepare('SELECT * FROM bank_statements WHERE id=?').get(+statementId);
  if (!st) throw err(404, 'الكشف مش موجود');
  const used = matchedRefs();
  const cands = cashMovements({ showTest: true }).filter((c) => !used.has(c.kind + '|' + c.ref));
  const lines = D.db.prepare("SELECT * FROM bank_statement_lines WHERE statement_id=? AND match_status='unmatched' ORDER BY seq").all(st.id);
  let n = 0;
  for (const l of lines) {
    const amt = r2(Math.abs(N(l.debit) || N(l.credit)));
    const dir = N(l.debit) ? 'in' : 'out';
    const hit = cands.filter((c) => Math.abs(c.amount - amt) < 0.011 && c.dir === dir)
      .map((c) => ({ c, d: daysDiff(l.value_date, c.date), refHit: !!(l.ref && c.ref && String(l.ref).includes(c.ref)) || !!(c.reference && String(l.ref || '').includes(c.reference)) }))
      .filter((x) => x.d <= 7)
      .sort((a, b) => (b.refHit ? 1 : 0) - (a.refHit ? 1 : 0) || a.d - b.d);
    if (!hit.length) continue;
    const best = hit[0];
    D.db.prepare("UPDATE bank_statement_lines SET match_status='matched', match_type='auto', matched_kind=?, matched_ref=?, matched_amount=?, matched_by=?, matched_at=? WHERE id=?").run(best.c.kind, best.c.ref, best.c.amount, (u && u.username) || null, nowISO(), l.id);
    used.add(best.c.kind + '|' + best.c.ref); n++;
  }
  logAct('auto_match', 'bank_statements', String(st.id), { after: { statement: st.id, matched: n } });
  return { matched: n };
}

function summary(st) {
  const ls = D.db.prepare('SELECT * FROM bank_statement_lines WHERE statement_id=? ORDER BY seq').all(st.id);
  const g = { total: ls.length, matched: 0, settled: 0, ignored: 0, unmatched: 0 };
  let mIn = 0, mOut = 0;
  for (const l of ls) {
    g[l.match_status] = (g[l.match_status] || 0) + 1;
    if (l.match_status === 'matched') { mIn = r2(mIn + N(l.debit)); mOut = r2(mOut + N(l.credit)); }
  }
  const open = ls.filter((l) => l.match_status === 'unmatched');
  return { counts: g, matched_in: mIn, matched_out: mOut, open_amount: r2(open.reduce((a, l) => a + Math.abs(N(l.debit) || N(l.credit)), 0)), reconciled: open.length === 0 };
}

function statementView(id) {
  ensure();
  const st = D.db.prepare('SELECT * FROM bank_statements WHERE id=?').get(+id);
  if (!st) return null;
  const acc = D.db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(st.account_id) || null;
  const lines = D.db.prepare('SELECT * FROM bank_statement_lines WHERE statement_id=? ORDER BY seq').all(st.id);
  const used = matchedRefs();
  const cands = cashMovements({ showTest: true }).filter((c) => !used.has(c.kind + '|' + c.ref));
  return { statement: st, account: acc, lines, candidates: cands.slice(0, 200), summary: summary(st) };
}

function createStatement(body, u) {
  ensure();
  const accId = +((body && body.account_id) || 0);
  const acc = D.db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(accId);
  if (!acc) throw err(400, 'اختار الحساب البنكي');
  const lines = Array.isArray(body && body.lines) ? body.lines : [];
  if (!lines.length) throw err(400, 'الكشف مفيهوش سطور');
  const info = D.db.prepare('INSERT INTO bank_statements (account_id,period_from,period_to,opening,closing,file_name,status,imported_by,imported_at,is_test) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(accId, (body.period_from || null), (body.period_to || null), N(body.opening), N(body.closing), (body.file_name || null), 'open', (u && u.username) || null, nowISO(), (body.is_test || acc.is_test) ? 1 : 0);
  const sid = Number(info.lastInsertRowid);
  const ins = D.db.prepare('INSERT INTO bank_statement_lines (statement_id,seq,value_date,description,ref,debit,credit,balance,is_test) VALUES (?,?,?,?,?,?,?,?,?)');
  let seq = 0;
  for (const l of lines) {
    const d = r2(l && l.debit), c = r2(l && l.credit);
    if (!d && !c) continue;
    ins.run(sid, ++seq, String((l && l.value_date) || '').slice(0, 10) || null, String((l && l.description) || '').slice(0, 300) || null, String((l && l.ref) || '').slice(0, 80) || null, d, c, l && l.balance != null ? r2(l.balance) : null, (body.is_test || acc.is_test) ? 1 : 0);
  }
  logAct('create', 'bank_statements', String(sid), { after: { account: accId, lines: seq, opening: N(body.opening), closing: N(body.closing), file: (body.file_name || null) } });
  return statementView(sid);
}

function setMatch(lineId, kind, ref, amount, u, type) {
  const l = D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(+lineId);
  if (!l) throw err(404, 'السطر مش موجود');
  if (l.match_status === 'settled') throw err(400, 'السطر متسوّى بقيد — مينفعش يتربط بحركة تانية');
  /* M9 (قرار main): الربط بيتحقق من قائمة الحركات المسموحة — النوع والاتجاه والعملة، والحركة مش مربوطة بسطر تاني */
  { const ALIAS = { ledger: 'ledger', invoice: 'invoice_payment', invoices: 'invoice_payment', invoice_payment: 'invoice_payment', gl: 'gl_entry', gl_entry: 'gl_entry', operation: 'operations', operations: 'operations', installment: 'installment_plans', installments: 'installment_plans' };
    const kk = ALIAS[String(kind || '').toLowerCase()];
    if (!kk) throw err(400, 'نوع الحركة «' + String(kind || '') + '» مش معروف.');
    const r = String(ref || '').trim(); if (!r) throw err(400, 'اكتب كود الحركة اللي هتربطها بالسطر.');
    const cand = cashMovements({ showTest: true }).find((c) => c.kind === kk && String(c.ref) === r) || null;
    if (!cand) throw err(404, 'الحركة ' + r + ' مش ضمن حركات النظام المتاحة للمطابقة.');
    if (matchedRefs().has(kk + '|' + r)) throw err(400, 'الحركة ' + r + ' مربوطة بسطر كشف تاني بالفعل — افك ربطها الأول.');
    const st = D.db.prepare('SELECT * FROM bank_statements WHERE id=?').get(l.statement_id) || null;
    const acc = st ? (D.db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(st.account_id) || null) : null;
    const accCur = K.curOf((acc && acc.currency) || BASE);
    if (String(cand.cur || BASE) !== accCur) throw err(400, 'عملة الحركة (' + (cand.cur || BASE) + ') مش عملة الحساب البنكي (' + accCur + ') — مفيش مطابقة بين عملتين.');
    const dir = N(l.debit) ? 'in' : 'out';
    if (cand.dir !== dir) throw err(400, 'اتجاه الحركة (' + (cand.dir === 'in' ? 'داخل' : 'خارج') + ') مش اتجاه سطر الكشف (' + (dir === 'in' ? 'داخل' : 'خارج') + ').');
    const lineAmt = Math.abs(N(l.debit) || N(l.credit));
    const amt = r2(amount == null || amount === '' ? lineAmt : amount);
    if (!(amt > 0)) throw err(400, 'المبلغ لازم أكبر من صفر.');
    if (lineAmt > 0 && amt > lineAmt + 0.01) throw err(400, 'المبلغ المربوط (' + amt + ') أكبر من مبلغ سطر الكشف (' + lineAmt + ').');
    if (amt > r2(cand.amount) + 0.01) throw err(400, 'المبلغ المربوط (' + amt + ') أكبر من مبلغ الحركة نفسها (' + r2(cand.amount) + ').');
    kind = kk; ref = r; amount = amt; }
  D.db.prepare("UPDATE bank_statement_lines SET match_status='matched', match_type=?, matched_kind=?, matched_ref=?, matched_amount=?, matched_by=?, matched_at=? WHERE id=?").run(type || 'manual', kind, ref, r2(amount), (u && u.username) || null, nowISO(), l.id);
  logAct('match', 'bank_statement_lines', lineRef(l), { after: { matched: kind + '|' + ref, amount: r2(amount) } });
  return D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(l.id);
}

function unmatch(lineId, u) {
  const l = D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(+lineId);
  if (!l) throw err(404, 'السطر مش موجود');
  if (l.match_status === 'settled') throw err(400, 'السطر متسوّى بقيد — اعكس القيد الأول');
  D.db.prepare("UPDATE bank_statement_lines SET match_status='unmatched', match_type=NULL, matched_kind=NULL, matched_ref=NULL, matched_amount=NULL, matched_by=?, matched_at=? WHERE id=?").run((u && u.username) || null, nowISO(), l.id);
  logAct('unmatch', 'bank_statement_lines', lineRef(l), { before: { matched: l.matched_kind + '|' + l.matched_ref } });
  return D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(l.id);
}

function settle(lineId, u, body) {
  ensure();
  const l = D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(+lineId);
  if (!l) throw err(404, 'السطر مش موجود');
  if (l.match_status === 'settled') throw err(400, 'السطر متسوّى بالفعل');
  const st = D.db.prepare('SELECT * FROM bank_statements WHERE id=?').get(l.statement_id);
  const acc = D.db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(st.account_id);
  const bankCode = (acc && acc.gl_account) || '1020';
  const contra = String((body && body.contra_account) || '').trim();   /* M10: الحساب المقابل من الطلب بس بعد التحقق — مفيش افتراضي صامت */
  if (!contra) throw err(400, 'اختار الحساب المقابل للتسوية (contra_account) — مفيش حساب افتراضي.');
  { const ga = D.db.prepare('SELECT code,name,is_bank,active FROM gl_accounts WHERE code=?').get(contra);
    if (!ga) throw err(400, 'الحساب المقابل ' + contra + ' مش موجود في شجرة الحسابات.');
    if (!ga.active) throw err(400, 'الحساب المقابل ' + contra + ' مقفول.');
    if (+ga.is_bank === 1) throw err(400, 'الحساب المقابل ' + contra + ' حساب بنكي — التسوية بتربط البنك بحساب تاني.');
    if (String(contra) === String(bankCode)) throw err(400, 'الحساب المقابل مايكونش نفس الحساب البنكي.'); }
  const amt = r2(Math.abs(N(l.debit) || N(l.credit)));
  if (!amt) throw err(400, 'السطر مفيهوش مبلغ');
  const isIn = !!N(l.debit);
  const lines = isIn
    ? [{ account_code: bankCode, debit: amt, credit: 0, note: l.description || '' }, { account_code: contra, debit: 0, credit: amt, note: l.description || '' }]
    : [{ account_code: contra, debit: amt, credit: 0, note: l.description || '' }, { account_code: bankCode, debit: 0, credit: amt, note: l.description || '' }];
  const _mm = 'قيد تسوية بند كشف بنكي — ' + (l.description || l.ref || ('سطر ' + l.seq));
  // موجة ١: العلم من الطلب أو من سطر الكشف — مش ثابت ١ (كان بيدفن قيود التسوية الحقيقية)
  const e = GL.create({ entry_date: l.value_date || today(), memo: _mm, ref: 'BANK-' + l.id, currency: (acc && acc.currency) || BASE, is_test: (body && body.is_test) ? 1 : ((l && l.is_test) || (acc && acc.is_test) ? 1 : 0), lines }, u);   // H6: كمان من الحساب البنكي نفسه (acc.is_test)
  D.db.prepare("UPDATE bank_statement_lines SET match_status='settled', match_type='settlement', matched_kind='gl_entry', matched_ref=?, matched_amount=?, matched_by=?, matched_at=? WHERE id=?").run(e.no, amt, (u && u.username) || null, nowISO(), l.id);
  logAct('settle', 'bank_statement_lines', lineRef(l), { after: { entry: e.no, amount: amt, contra } });
  return { line: D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(l.id), entry: { id: e.id, no: e.no, status: e.status, total: e.total } };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'bank') return false;
  ensure();
  const role = (u && u.role) || '';
  if (!READ_ROLES.includes(role)) throw forbid('المطابقة البنكية للإدارة والحسابات فقط');
  const need = () => { if (!WRITE_ROLES.includes(role)) throw forbid('المطابقة البنكية كتابة للحسابات والإدارة فقط'); };
  const showTest = role === 'admin' && String((req && req.url) || '').includes('show_test=1');

  if (method === 'GET' && p[1] === 'accounts' && !p[2]) return send(res, 200, { accounts: D.db.prepare('SELECT * FROM bank_accounts' + (showTest ? '' : ' WHERE coalesce(is_test,0)=0') + ' ORDER BY id').all() }), true;
  if (method === 'POST' && p[1] === 'accounts' && !p[2]) {
    need(); const b = await readBody(req);
    const code = String((b && b.code) || '').trim(); if (!code) throw bad('كود الحساب مطلوب');
    if (D.db.prepare('SELECT id FROM bank_accounts WHERE code=?').get(code)) throw bad('الكود مستخدم بالفعل');
    const info = D.db.prepare('INSERT INTO bank_accounts (code,label,bank,account_no,iban,currency,gl_account,opening_balance,opening_date,active,is_test,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, String(b.label || code), String(b.bank || ''), String(b.account_no || ''), String(b.iban || ''), String(b.currency || BASE), String(b.gl_account || '1020'), N(b.opening_balance), b.opening_date || null, b.active === 0 ? 0 : 1, b.is_test ? 1 : 0, (u && u.username) || null, nowISO());
    const made = D.db.prepare('SELECT * FROM bank_accounts WHERE id=?').get(Number(info.lastInsertRowid));
    logAct('create', 'bank_accounts', made.code, { after: { code: made.code, label: made.label, bank: made.bank, gl_account: made.gl_account, currency: made.currency } });
    return send(res, 200, made), true;
  }
  if (method === 'GET' && p[1] === 'statements' && !p[2]) {
    const acc = +String((req.url || '').match(/account=(\d+)/) || [0, 0])[1];
    const rows = D.db.prepare('SELECT * FROM bank_statements' + (acc ? ' WHERE account_id=' + acc : '') + ' ORDER BY id DESC LIMIT 100').all();
    return send(res, 200, { statements: rows.map((s) => ({ id: s.id, account_id: s.account_id, period_from: s.period_from, period_to: s.period_to, opening: s.opening, closing: s.closing, status: s.status, imported_at: s.imported_at, summary: summary(s) })) }), true;
  }
  if (method === 'GET' && p[1] === 'statement' && p[2]) { const v = statementView(p[2]); if (!v) throw nf('الكشف مش موجود'); return send(res, 200, v), true; }
  if (method === 'POST' && p[1] === 'statements' && !p[2]) { need(); return send(res, 200, createStatement(await readBody(req), u)), true; }
  if (method === 'POST' && p[1] === 'statement' && p[2] && p[3] === 'auto') { need(); return send(res, 200, autoMatch(p[2], u)), true; }
  if (method === 'POST' && p[1] === 'line' && p[2] && p[3] === 'match') { need(); const b = await readBody(req); return send(res, 200, setMatch(p[2], String(b.kind || 'ledger'), String(b.ref || ''), N(b.amount), u, 'manual')), true; }
  if (method === 'POST' && p[1] === 'line' && p[2] && p[3] === 'unmatch') { need(); return send(res, 200, unmatch(p[2], u)), true; }
  if (method === 'POST' && p[1] === 'line' && p[2] && p[3] === 'settle') { need(); return send(res, 200, settle(p[2], u, await readBody(req))), true; }
  if (method === 'POST' && p[1] === 'line' && p[2] && p[3] === 'ignore') { need(); D.db.prepare("UPDATE bank_statement_lines SET match_status='ignored', matched_by=?, matched_at=? WHERE id=?").run((u && u.username) || null, nowISO(), +p[2]); const ig = D.db.prepare('SELECT * FROM bank_statement_lines WHERE id=?').get(+p[2]); logAct('ignore', 'bank_statement_lines', lineId(ig), {}); return send(res, 200, { ok: true }), true; }
  return false;
}

module.exports = { setMatch, unmatch, ensure, route, cashMovements, statementView, createStatement, autoMatch, settle, summary };
