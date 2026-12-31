'use strict';
// DEF-101 — كشوف البنك بتتعرض لحساب واحد بس: `account` إجباري ورقمي، والحساب الغلط بيرجّع قايمة فاضية
// (مش «كل الكشوف») — قبل كده أي قيمة غلط كانت بترجّع كل الحسابات (تسريب بيانات مالية).
const DIR = require('./_drill').mk('def101-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def101');
const B = require('../bank');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const call = async (url, ck) => { let out = null, code = 200; const res = { setHeader: () => {}, writeHead: () => {}, end: () => {} };
  const ctx = { req: { url }, res, p: ['bank', 'statements'], method: 'GET', u: { role: 'accountant', username: 'acc101' }, send: (r, c, b) => { code = c; out = b; },
    readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'مش موجود'), { status: 404 }) };
  try { await B.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message }; }
  return { code, out }; };

(async () => {
  try {
    B.ensure();
    H.D.db.prepare("INSERT INTO bank_accounts (code,label,bank,account_no,iban,currency,gl_account,opening_balance,opening_date,active,is_test) VALUES('BA1','حساب أ','بنك','111','','جنيه','1020',0,'2026-01-01',1,0)").run();
    H.D.db.prepare("INSERT INTO bank_accounts (code,label,bank,account_no,iban,currency,gl_account,opening_balance,opening_date,active,is_test) VALUES('BA2','حساب ب','بنك','222','','جنيه','1020',0,'2026-01-01',1,0)").run();
    const a1 = H.D.db.prepare("SELECT id FROM bank_accounts WHERE code='BA1'").get().id;
    const a2 = H.D.db.prepare("SELECT id FROM bank_accounts WHERE code='BA2'").get().id;
    const stCols = H.D.db.prepare('PRAGMA table_info(bank_statements)').all().map((c) => c.name);
    const atCol = stCols.includes('created_at') ? 'created_at' : (stCols.includes('at') ? 'at' : null);
    const ins = (acc) => atCol
      ? H.D.db.prepare('INSERT INTO bank_statements (account_id,period_from,period_to,' + atCol + ') VALUES(?,?,?,?)').run(acc, '2026-12-01', '2026-12-31', '2026-12-31')
      : H.D.db.prepare('INSERT INTO bank_statements (account_id,period_from,period_to) VALUES(?,?,?)').run(acc, '2026-12-01', '2026-12-31');
    ins(a1); ins(a2);

    // ١) من غير account ⇒ ٤٠٠ (مش كل الكشوف)
    let r = await call('/api/bank/statements');
    ok(r.code === 400 && /account/.test(String((r.out && r.out.error) || '')), '١) من غير account ⇒ ٤٠٠', r.code + ' ' + (r.out && r.out.error));
    // ٢) account مش رقم / حقن ⇒ ٤٠٠
    r = await call('/api/bank/statements?account=abc');
    ok(r.code === 400, '٢) account مش رقم ⇒ ٤٠٠', r.code);
    r = await call('/api/bank/statements?account=1%20OR%201=1');
    ok(r.code === 400, '٣) محاولة حقن في account ⇒ ٤٠٠', r.code);
    // ٣) حساب صح ⇒ كشوفه بس
    r = await call('/api/bank/statements?account=' + a1);
    const list = (r.out && (r.out.statements || r.out.rows)) || [];
    ok(r.code === 200 && list.length === 1 && Number(list[0].account_id) === Number(a1), '٤) الحساب الصح ⇒ كشوفه هو بس', JSON.stringify(list).slice(0, 120));
    // ٤) حساب مش موجود ⇒ قايمة فاضية (مش كل الكشوف)
    r = await call('/api/bank/statements?account=999999');
    const empty = (r.out && (r.out.statements || r.out.rows)) || [];
    ok(r.code === 200 && empty.length === 0, '٥) حساب غلط ⇒ قايمة فاضية مش كل الكشوف', JSON.stringify(empty).slice(0, 120));
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
