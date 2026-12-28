'use strict';
// test/wallet-client-items-2506-2511.test.js — بنود محفظة العميل بالاسم (أمر ٢٨ ديسمبر ٢٠٢٦)
//   CLIENT-WALLET · CLIENT-WALLET-CORE · CLIENT-WALLET-TOPUP · CLIENT-WALLET-PAY-TRIP · CLIENT-WALLET-REFUND
//   الغرض: تتبع كل بند من بنود الشيت بدليل بالاسم — السلوك موجود، ده تسمية وتغطية بس (مفيش كود جديد).
//   node test/wallet-client-items-2506-2511.test.js
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', sort INTEGER NOT NULL DEFAULT 100, created_at TEXT);
CREATE TABLE gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT,
  source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT,
  currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
  account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT UNIQUE NOT NULL, op_code TEXT, party_code TEXT,
  issue_date TEXT, currency TEXT DEFAULT 'جنيه', total REAL NOT NULL DEFAULT 0, status TEXT DEFAULT 'صادرة', is_test INTEGER DEFAULT 0);
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL, at TEXT NOT NULL, amount REAL NOT NULL,
  currency TEXT DEFAULT 'جنيه', method TEXT, reference TEXT, note TEXT, received_by TEXT, voided_at TEXT, voided_by TEXT, void_reason TEXT, idem_key TEXT);
CREATE TABLE bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT UNIQUE, op_code TEXT, status TEXT DEFAULT 'valid');
INSERT INTO parties(code,name,type) VALUES('C1','عميل بند ٢٥٠٦','عميل');
INSERT INTO gl_accounts(code,name,type,sort,created_at) VALUES
 ('1010','النقدية — كاش','asset',1010,'t'),('1020','النقدية — تحويل بنكي','asset',1020,'t'),
 ('1030','النقدية — إنستاباي','asset',1030,'t'),('1040','النقدية — شيك','asset',1040,'t'),
 ('1050','النقدية — محفظة إلكترونية','asset',1050,'t'),
 ('1100','العملاء','asset',1100,'t'),('1110','الموردين','liability',1110,'t'),('1130','مديونية عربيات','asset',1130,'t'),
 ('1210','وقود مدفوع مقدمًا','asset',1210,'t'),
 ('2110','أرصدة أطراف مقدمة — المحفظة الأم','liability',2110,'t'),('2111','أرصدة مقدمة — وقود','liability',2111,'t'),
 ('2112','أرصدة مقدمة — رسوم طريق','liability',2112,'t'),('2113','أرصدة مقدمة — خدمات ديزل','liability',2113,'t'),
 ('3000','إيرادات النقل','income',3000,'t'),('4000','تكلفة النقل','expense',4000,'t');
`);
let T = '2026-12-28T04:00:00';
const ledgerRows = [];
const stub = { db, now: () => T,
  insert: (e, obj, user) => { if (e === 'ledger') { ledgerRows.push({ obj, user }); return ledgerRows.length; } return 0; },
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {} };
const Module = require('module');
const origLoad = Module._load;
Module._load = function (request) { if (request === './db') return stub; return origLoad.apply(this, arguments); };
const W = require('../wallet');
const H = require('../wallet-http');
W.use(stub, require('./_wallet-gl-fake')(db)); W.ensure();
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('CASH', 'cash', 'كاش', 'EGP', '1010', 10, T);
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('BANK-NBE', 'bank', 'بنك مصر', 'EGP', '1020', 20, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
const per = {};
const item = (code) => { per[code] = per[code] || { pass: 0, fail: 0 }; return (c, m) => { ok(c, code + ' — ' + m); per[code][c ? 'pass' : 'fail']++; }; };
function mkErr(status) { return (msg) => { const e = new Error(msg || String(status)); e.status = status; e.code = 'HTTP_' + status; throw e; }; }
async function call(path, method, user, body) {
  const [pp] = String(path).split('?');
  const p = pp.split('/').filter(Boolean);
  let out = null;
  const send = (res, status, b) => { out = { status, body: b }; return true; };
  const ctx = { req: { url: '/api/' + path }, res: {}, p, method, u: user, send,
    readBody: async () => body || {}, bad: mkErr(400), forbid: mkErr(403), nf: mkErr(404) };
  try { const r = H.route(ctx); if (r && typeof r.then === 'function') await r; }
  catch (e) { out = { status: e.status || 500, body: Object.assign({ error: e.message, code: e.code }, e.extra || {}), error: e }; }
  return out;
}
const CLIENT = { id: 2, role: 'portal', party: 'C1', username: 'c1' };
const FIN = { id: 1, role: 'accountant', username: 'acc' };

(async () => {
  // ================= CLIENT-WALLET (٢٥٠٦) =================
  const t2506 = item('CLIENT-WALLET');
  const acc = W.partyAccount('client', 'C1', 'main', null, 'EGP');
  const row = db.prepare('SELECT * FROM wallet_accounts WHERE id=?').get(acc.id);
  t2506(row && row.class === 'party' && row.party_type === 'client' && row.party_code === 'C1' && row.channel === 'main',
    'محفظة العميل موجودة ومربوطة بالطرف (class=party · type=client · code=C1 · channel=main)');
  t2506(row && row.gl_code === '2110', 'المحفظة مربوطة بحساب التزام في الدليل (٢١١٠) — مش حساب إيراد');
  let r = await call('wallet', 'GET', CLIENT);
  t2506(r.status === 200 && r.body.party_code === 'C1', 'العميل بيقرا محفظته من /api/wallet بحسابه (party_code=C1)');
  let mismatch = null;
  try { W.post({ kind: 'topup', amount_minor: 10000, currency: 'USD', debit: W.companyAccount('1010', 'USD'), credit: acc }); } catch (e) { mismatch = e; }
  t2506(mismatch && mismatch.code === 'CURRENCY_MISMATCH', 'مفيش تحويل عملات جوه المحفظة — عملة الحركة = عملة الحساب (CURRENCY_MISMATCH)');

  // ================= CLIENT-WALLET-CORE (٢٥٠٧) =================
  const t2507 = item('CLIENT-WALLET-CORE');
  W.topup({ party_type: 'client', party_code: 'C1', amount_minor: 50000, method_code: 'CASH', created_by: 'acc', source_id: 'FT-1' });
  const viewBal = db.prepare('SELECT balance_minor FROM v_wallet_balance WHERE account_id=?').get(acc.id).balance_minor;
  const sumBal = db.prepare("SELECT COALESCE(SUM(CASE WHEN credit_account_id=? THEN amount_minor ELSE -amount_minor END),0) AS s FROM wallet_movements WHERE debit_account_id=? OR credit_account_id=?").get(acc.id, acc.id, acc.id).s;
  t2507(money(viewBal) === 500 && Number(sumBal) === Number(viewBal), 'الرصيد = مجموع الحركات (٥٠٠ = ٥٠٠) — مفيش عمود رصيد مصدر حقيقة');
  t2507(Number(db.prepare('SELECT balance_cached FROM wallet_accounts WHERE id=?').get(acc.id).balance_cached) === Number(viewBal), 'الرصيد الكاش مطابق للمجموع (فرق = صفر)');
  const mvRows = db.prepare("SELECT * FROM wallet_movements WHERE credit_account_id=? AND kind='topup'").all(acc.id);
  let twoLines = true, balanced = true;
  for (const m of mvRows) {
    const ls = db.prepare('SELECT debit,credit FROM gl_lines WHERE entry_id=?').all(m.gl_entry_id);
    if (ls.length !== 2) twoLines = false;
    const d = Math.round(ls.reduce((a, x) => a + Number(x.debit), 0) * 100), c = Math.round(ls.reduce((a, x) => a + Number(x.credit), 0) * 100);
    if (d !== c) balanced = false;
  }
  t2507(twoLines && mvRows.length > 0, 'كل حركة ليها قيد بسطرين في gl_lines (قيد مزدوج على gl.js)');
  t2507(balanced, 'كل قيد متوازن: مدين = دائن');
  let neg = null;
  try { W.spend({ party_type: 'client', party_code: 'C1', amount_minor: 60000, credit: W.companyAccount('1110', 'EGP'), created_by: 'acc' }); } catch (e) { neg = e; }
  t2507(neg && neg.code === 'INSUFFICIENT_FUNDS' && neg.http === 409, 'منع الرصيد السالب من الكود: صرف ٦٠٠ والرصيد ٥٠٠ ⇒ ٤٠٩ INSUFFICIENT_FUNDS');
  let trig = null;
  try {
    db.prepare("INSERT INTO wallet_movements(movement_no,occurred_at,kind,currency,amount_minor,debit_account_id,credit_account_id,source_type,created_by,created_at) VALUES('WM-T',?, 'spend','EGP',60000,?,?,'manual','t',?)")
      .run(T, acc.id, W.companyAccount('1010', 'EGP').id, T);
  } catch (e) { trig = String(e.message || e); }
  t2507(!!trig && trig.indexOf('INSUFFICIENT_FUNDS') >= 0, 'ومانع من القاعدة نفسها: تريجر trg_wm_no_negative بيرفض أي INSERT مباشر');

  // ================= CLIENT-WALLET-TOPUP (٢٥٠٨) =================
  const t2508 = item('CLIENT-WALLET-TOPUP');
  r = await call('wallet/topup', 'POST', CLIENT, { amount: 700, method_code: 'BANK-NBE', method_ref: 'TRX-77' });
  const ordNo = r.body.order_no;
  t2508(r.status === 200 && r.body.status === 'pending' && r.body.balance === 500, 'طلب شحن ٧٠٠ ⇒ معلّق والرصيد ما اتحركش (إثبات مرفوع مش اعتماد)');
  const chans = W.channels();
  t2508(chans.length === 4 && chans.map((c) => c.code).sort().join(',') === 'fuel,main,services,toll', 'القنوات (wallet_channels) صفوف بيانات: main · fuel · toll · services');
  db.prepare("INSERT INTO wallet_channels(code,name_ar,name_en,sort,active,created_at) VALUES('insurance','تأمين','Insurance',50,1,?)").run(T);
  const chans2 = W.channels();
  t2508(chans2.length === 5 && chans2.some((c) => c.code === 'insurance'), 'قناة جديدة = صف جديد في wallet_channels — بتظهر من غير أي تغيير في الكود');
  r = await call('wallet/orders/' + ordNo + '/reject', 'POST', FIN, { reason: 'إثبات مش واضح' });
  t2508(r.status === 200 && r.body.status === 'rejected' && r.body.balance === 500, 'رفض الطلب ⇒ مرفوض والرصيد زي ما هو (٥٠٠)');
  r = await call('wallet/topup', 'POST', CLIENT, { amount: 700, method_code: 'BANK-NBE', method_ref: 'TRX-78' });
  const okNo = r.body.order_no;
  r = await call('wallet/orders/' + okNo + '/approve', 'POST', FIN, {});
  t2508(r.status === 200 && r.body.status === 'posted' && r.body.balance === 1200, 'اعتماد الطلب ⇒ مرحّل والرصيد ١٢٠٠');

  // ================= CLIENT-WALLET-PAY-TRIP (٢٥٠٩) =================
  const t2509 = item('CLIENT-WALLET-PAY-TRIP');
  db.prepare("INSERT INTO invoices(invoice_no,party_code,issue_date,currency,total,is_test) VALUES('INV-2509','C1','2026-12-28','جنيه',300,0)").run();
  const balBefore = money(W.balance(acc.id));
  r = await call('wallet/pay-trip', 'POST', CLIENT, { invoice_ref: 'INV-2509', amount: 500 });
  t2509(r.status === 200 && r.body.applied === 300 && r.body.capped === true, 'طلب ٥٠٠ على فاتورة متبقيها ٣٠٠ ⇒ بيتخصم ٣٠٠ بس (capped)');
  t2509(r.body.balance === balBefore - 300 && W.invoiceRemaining({ invoice_ref: 'INV-2509' }).remaining_minor === 0,
    'الرصيد ' + balBefore + ' → ' + (balBefore - 300) + ' والمتبقي على الفاتورة صفر');
  const payRow = db.prepare("SELECT * FROM invoice_payments WHERE invoice_no='INV-2509'").get();
  t2509(payRow && payRow.amount === 300 && payRow.method === 'محفظة إلكترونية' && payRow.reference === r.body.movement_no,
    'الدفعة اتسجلت على الفاتورة (٣٠٠ · محفظة إلكترونية · رقم الحركة ' + (payRow && payRow.reference) + ')');
  t2509(money(W.balance(acc.id)) === balBefore - 300, 'الزيادة (٢٠٠) فضلت في المحفظة — مفيش خصم أكبر من المتبقي');
  r = await call('wallet/pay-trip', 'POST', CLIENT, { invoice_ref: 'INV-2509', amount: 100 });
  t2509(r.status === 200 && r.body.skipped === true, 'فاتورة مسددة ⇒ مفيش خصم ومفيش خطأ (skipped)');

  // ================= CLIENT-WALLET-REFUND (٢٥١٠) =================
  const t2510 = item('CLIENT-WALLET-REFUND');
  // آخر شحن كان BANK-NBE (الاعتماد اللي فوق) ⇒ الاسترداد لازم يرجع على البنك ١٠٢٠
  const bankBefore = Number(db.prepare("SELECT COALESCE(SUM(credit),0) AS c FROM gl_lines WHERE account_code='1020'").get().c);
  const cashBefore = Number(db.prepare("SELECT COALESCE(SUM(credit),0) AS c FROM gl_lines WHERE account_code='1010'").get().c);
  W.refund({ party_type: 'client', party_code: 'C1', amount_minor: 20000, created_by: 'acc', approved_by: 'acc', method_code: 'CASH' });
  const bankAfter = Number(db.prepare("SELECT COALESCE(SUM(credit),0) AS c FROM gl_lines WHERE account_code='1020'").get().c);
  const cashAfter = Number(db.prepare("SELECT COALESCE(SUM(credit),0) AS c FROM gl_lines WHERE account_code='1010'").get().c);
  t2510(bankAfter === bankBefore + 200, 'استرداد ٢٠٠ رجع على البنك ١٠٢٠ (نفس وسيلة آخر شحن) — مش على الكاش اللي طلبه الطلب');
  t2510(cashAfter === cashBefore, 'مفيش أي دائن على الكاش ١٠١٠ من الاسترداد');
  let over = null;
  try { W.refund({ party_type: 'client', party_code: 'C1', amount_minor: 999999, created_by: 'acc', approved_by: 'acc' }); } catch (e) { over = e; }
  t2510(over && over.code === 'INSUFFICIENT_FUNDS', 'استرداد أكبر من الرصيد ⇒ مرفوض (INSUFFICIENT_FUNDS) — مفيش رصيد سالب');

  console.log('\n--- حصر البنود ---');
  for (const k of Object.keys(per)) console.log(k + ': ' + per[k].pass + ' ✓ / ' + per[k].fail + ' ✗');
  console.log((fail === 0 ? 'OK ' : 'FAILED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
