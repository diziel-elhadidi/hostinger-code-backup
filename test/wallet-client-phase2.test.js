'use strict';
// test/wallet-client-phase2.test.js — المرحلة ٢ من أمر المحفظة (٢٨ ديسمبر ٢٠٢٦): واجهة العميل
//   شحن الرصيد · الخصم على النقلة · الاسترداد · بوابة ٤٠٩ — + التيستات الإلزامية الستة.
//   node test/wallet-client-phase2.test.js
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
INSERT INTO gl_accounts(code,name,type,sort,created_at) VALUES
 ('1010','النقدية — كاش','asset',1010,'t'),('1020','النقدية — تحويل بنكي','asset',1020,'t'),
 ('1030','النقدية — إنستاباي','asset',1030,'t'),('1040','النقدية — شيك','asset',1040,'t'),
 ('1050','النقدية — محفظة إلكترونية','asset',1050,'t'),
 ('1100','العملاء','asset',1100,'t'),('1110','الموردين','liability',1110,'t'),('1130','مديونية عربيات','asset',1130,'t'),
 ('1210','وقود مدفوع مقدمًا','asset',1210,'t'),
 ('2110','أرصدة أطراف مقدمة — المحفظة الأم','liability',2110,'t'),('2111','أرصدة مقدمة — وقود','liability',2111,'t'),
 ('2112','أرصدة مقدمة — رسوم طريق','liability',2112,'t'),('2113','أرصدة مقدمة — خدمات ديزل','liability',2113,'t'),
 ('3000','إيرادات النقل','income',3000,'t'),('4000','تكلفة النقل','expense',4000,'t');
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT UNIQUE NOT NULL, op_code TEXT, party_code TEXT,
  issue_date TEXT, currency TEXT DEFAULT 'جنيه', total REAL NOT NULL DEFAULT 0, status TEXT DEFAULT 'صادرة');
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL, at TEXT NOT NULL, amount REAL NOT NULL,
  currency TEXT DEFAULT 'جنيه', method TEXT, reference TEXT, note TEXT, received_by TEXT, voided_at TEXT, voided_by TEXT, void_reason TEXT);
CREATE TABLE bols (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT UNIQUE, op_code TEXT, status TEXT DEFAULT 'valid');
INSERT INTO parties(code,name,type) VALUES('CLI1','عميل أ','عميل'),('CLI2','عميل ب','عميل'),('CLI3','عميل ج','عميل'),('CLI4','عميل د','عميل'),('OWN1','مالك تجريبي','مالك فرد');
INSERT INTO invoices(invoice_no,party_code,issue_date,currency,total) VALUES
 ('INV-9001','CLI1','2026-12-28','جنيه',400),
 ('INV-9002','CLI1','2026-12-28','جنيه',1000),
 ('INV-CAP','CLI4','2026-12-28','جنيه',300),
 ('INV-ZERO','CLI4','2026-12-28','جنيه',100),
 ('INV-CAP2','CLI3','2026-12-28','جنيه',300);
INSERT INTO invoice_payments(invoice_no,at,amount,currency,method) VALUES('INV-ZERO','2026-12-28T02:00:00',100,'جنيه','CASH');
`);
let T = '2026-12-28T03:00:00';
const stub = { db, now: () => T,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {} };

const Module = require('module');
const origLoad = Module._load;
Module._load = function (request) { if (request === './db') return stub; return origLoad.apply(this, arguments); };
const W = require('../wallet');
const H = require('../wallet-http');
W.use(stub, require('./_wallet-gl-fake')(db)); W.ensure();
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('BANK-NBE', 'bank', 'بنك مصر', 'EGP', '1020', 20, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
function mkErr(status) { return (msg) => { const e = new Error(msg || String(status)); e.status = status; e.code = 'HTTP_' + status; throw e; }; }
async function call(path, method, user, body) {
  const [pp, qs] = String(path).split('?');
  const p = pp.split('/').filter(Boolean);
  let out = null;
  const send = (res, status, b) => { out = { status, body: b }; return true; };
  const ctx = { req: { url: '/api/' + path }, res: {}, p, method, u: user, send,
    readBody: async () => body || {}, bad: mkErr(400), forbid: mkErr(403), nf: mkErr(404) };
  try { const r = H.route(ctx); if (r && typeof r.then === 'function') await r; }
  // نفس شكل رد server.js: error + code + extra مفروشة على الجسم
  catch (e) { out = { status: e.status || 500, body: Object.assign({ error: e.message, code: e.code }, e.extra || {}), error: e }; }
  return out;
}
const CLIENT1 = { id: 2, role: 'portal', party: 'CLI1', username: 'cli1' };
const CLIENT2 = { id: 3, role: 'portal', party: 'CLI2', username: 'cli2' };
const FINU = { id: 1, role: 'accountant', username: 'acc' };
const glBalanced = () => {
  const r = db.prepare('SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(credit),0) AS c FROM gl_lines').get();
  return money(Math.round((Number(r.d) - Number(r.c)) * 100)) === 0;
};

(async () => {
  // ===== ١) شحن الرصيد: طلب ⇒ معلّق ⇒ اعتماد المالية =====
  let r = await call('wallet/topup', 'POST', CLIENT1, { amount: 1000, method_code: 'BANK-NBE', method_ref: 'TRX-100' });
  ok(r.status === 200 && r.body.status === 'pending' && r.body.balance === 0, 'شحن ١٠٠٠ ⇒ طلب معلّق والرصيد لسه صفر (إثبات مرفوع مش اعتماد)');
  const topNo = r.body.order_no;
  r = await call('wallet/orders/' + topNo + '/approve', 'POST', CLIENT1, {});
  ok(r.status === 403, 'العميل مايعتمدش شحنه بنفسه (403)');
  r = await call('wallet/orders/' + topNo + '/approve', 'POST', FINU, {});
  ok(r.status === 200 && r.body.balance === 1000, 'المالية اعتمدت ⇒ رصيد CLI1 = ١٠٠٠');
  const acc1 = W.partyAccount('client', 'CLI1', 'main', null, 'EGP');

  // ===== ٢) الخصم على النقلة بيتسجل مرة واحدة =====
  r = await call('wallet/pay-trip', 'POST', CLIENT1, { invoice_ref: 'INV-9001', amount: 400 });
  ok(r.status === 200 && r.body.duplicate === false && r.body.balance === 600, 'خصم ٤٠٠ على النقلة INV-9001 ⇒ الرصيد ٦٠٠');
  const mv1 = r.body.movement_no;
  r = await call('wallet/pay-trip', 'POST', CLIENT1, { invoice_ref: 'INV-9001', amount: 400 });
  const cnt = db.prepare("SELECT COUNT(*) AS c FROM wallet_movements WHERE source_type='trip_invoice' AND source_id='INV-9001'").get().c;
  ok(r.status === 200 && r.body.duplicate === true && r.body.movement_no === mv1 && cnt === 1, 'نفس الفاتورة تاني ⇒ مفيش حركة جديدة (حركة واحدة · duplicate=true)');
  ok(money(W.balance(acc1)) === 600, 'الرصيد مااتخصمش مرتين (٦٠٠)');

  // ===== ٣) بوابة ٤٠٩ عند الرصيد الناقص =====
  r = await call('wallet/gate', 'POST', CLIENT1, { amount: 5000 });
  ok(r.status === 409 && r.body.code === 'INSUFFICIENT_FUNDS' && r.body.available_minor === 60000 && r.body.required_minor === 500000,
    'بوابة ٤٠٩: المتاح ٦٠٠ والمطلوب ٥٠٠٠ — الرقمين في الرد');
  r = await call('wallet/gate', 'POST', CLIENT1, { amount: 600 });
  ok(r.status === 200 && r.body.balance_after === 0, 'بوابة الرصيد الكافي: ٦٠٠ ⇒ تسمح (الباقي صفر)');

  // ===== ٤) رصيد مايقلش تحت الصفر =====
  const before = money(W.balance(acc1));
  let neg = null;
  try { W.spend({ party_type: 'client', party_code: 'CLI1', amount_minor: 60100, created_by: 't', credit: W.companyAccount('1110', 'EGP') }); } catch (e) { neg = e; }
  ok(neg && neg.code === 'INSUFFICIENT_FUNDS' && neg.http === 409, 'صرف ٦٠١ والرصيد ٦٠٠ ⇒ مرفوض ٤٠٩ من الكود');
  ok(money(W.balance(acc1)) === before, 'الرصيد زي ما هو بعد الرفض (' + before + ')');
  let trig = null;
  try {
    db.prepare("INSERT INTO wallet_movements(movement_no,occurred_at,kind,currency,amount_minor,debit_account_id,credit_account_id,source_type,created_by,created_at) VALUES('WM-TRIG',?, 'spend','EGP',60100,?,?,'manual','t',?)")
      .run(T, acc1.id, W.companyAccount('1010', 'EGP').id, T);
  } catch (e) { trig = String(e.message || e); }
  ok(!!trig && trig.indexOf('INSUFFICIENT_FUNDS') >= 0, 'حتى INSERT مباشر في الجدول بيترفض بالتريجر (مش فحص كود بس)');

  // ===== ٥) الاسترداد مايعديش الرصيد =====
  r = await call('wallet/refund', 'POST', CLIENT1, { amount: 900, method_code: 'BANK-NBE' });
  ok(r.status === 409 && r.body.code === 'INSUFFICIENT_FUNDS', 'استرداد ٩٠٠ والرصيد ٦٠٠ ⇒ مرفوض ٤٠٩');
  r = await call('wallet/refund', 'POST', CLIENT1, { amount: 600, method_code: 'BANK-NBE' });
  ok(r.status === 200 && r.body.status === 'pending' && r.body.balance === 600, 'استرداد ٦٠٠ ⇒ طلب معلّق والرصيد ماينقصش قبل الاعتماد');
  r = await call('wallet/orders/' + r.body.order_no + '/approve', 'POST', FINU, {});
  ok(r.status === 200 && r.body.balance === 0, 'اعتماد الاسترداد ⇒ الرصيد صفر (مابقاش سالب)');

  // ===== ٦) كل طرف يشوف محفظته بس =====
  W.topup({ party_type: 'client', party_code: 'CLI2', amount_minor: 30000, method_code: 'BANK-NBE', created_by: 'acc', source_id: 'FT-C2' });
  r = await call('wallet', 'GET', CLIENT1);
  ok(r.status === 200 && r.body.party_code === 'CLI1' && r.body.main_total === 0, 'CLI1 بيشوف محفظته بس (٠) — مش رصيد CLI2');
  const acc2 = W.partyAccount('client', 'CLI2', 'main', null, 'EGP');
  r = await call('wallet/statement?account_id=' + acc2.id, 'GET', CLIENT1);
  ok(r.status === 403, 'CLI1 مايفتحش كشف محفظة CLI2 (403)');
  r = await call('wallet/pay-trip', 'POST', CLIENT1, { invoice_ref: 'INV-9002', amount: 100 });
  ok(r.status === 409, 'CLI1 مايصرفش من رصيد غيره — رصيده صفر ⇒ ٤٠٩');

  // ===== ٩) سقف الفاتورة (قرار محمد ٢٨/١٢): المتبقي بس بيتخصم والباقي يفضل في المحفظة =====
  const CLIENT3 = { id: 5, role: 'portal', party: 'CLI3', username: 'cli3' };
  const CLIENT4 = { id: 6, role: 'portal', party: 'CLI4', username: 'cli4' };
  W.topup({ party_type: 'client', party_code: 'CLI4', amount_minor: 100000, method_code: 'BANK-NBE', created_by: 'acc', source_id: 'FT-C4' });
  W.topup({ party_type: 'client', party_code: 'CLI3', amount_minor: 10000, method_code: 'BANK-NBE', created_by: 'acc', source_id: 'FT-C3' });
  const acc4 = W.partyAccount('client', 'CLI4', 'main', null, 'EGP');
  const acc3 = W.partyAccount('client', 'CLI3', 'main', null, 'EGP');
  // أ) فاتورة متبقي عليها ٣٠٠ · الطلب ٥٠٠ · الرصيد ١٠٠٠ ⇒ خصم ٣٠٠ والرصيد ٧٠٠
  r = await call('wallet/pay-trip', 'POST', CLIENT4, { invoice_ref: 'INV-CAP', amount: 500 });
  ok(r.status === 200 && r.body.applied === 300 && r.body.balance === 700 && r.body.invoice_remaining === 0 && r.body.capped === true,
    'فاتورة متبقيها ٣٠٠ والطلب ٥٠٠ والرصيد ١٠٠٠ ⇒ خصم ٣٠٠ والرصيد ٧٠٠ (الباقي ٢٠٠ فضل في المحفظة)');
  ok(money(W.balance(acc4)) === 700 && W.invoiceRemaining({ invoice_ref: 'INV-CAP' }).remaining_minor === 30000,
    'المحفظة ٧٠٠ · والمتبقي المسجّل على الفاتورة نفسه (٣٠٠) — المحفظة مابتكتبش دفعة على الفاتورة (سؤال مفتوح)');
  // ب) فاتورة متبقي عليها ٠ ⇒ مفيش خصم ومفيش خطأ
  const beforeZero = money(W.balance(acc4));
  const mvCount0 = db.prepare("SELECT COUNT(*) AS c FROM wallet_movements WHERE source_id='INV-ZERO'").get().c;
  r = await call('wallet/pay-trip', 'POST', CLIENT4, { invoice_ref: 'INV-ZERO', amount: 500 });
  const mvCount1 = db.prepare("SELECT COUNT(*) AS c FROM wallet_movements WHERE source_id='INV-ZERO'").get().c;
  ok(r.status === 200 && r.body.skipped === true && r.body.applied === 0 && money(W.balance(acc4)) === beforeZero && mvCount0 === mvCount1,
    'فاتورة متبقيها ٠ ⇒ مفيش خصم ومفيش خطأ (الرصيد فضل ' + beforeZero + ' · صفر حركة)');
  // ج) الرصيد ١٠٠ والطلب ٥٠٠ على فاتورة متبقيها ٣٠٠ ⇒ ٤٠٩
  r = await call('wallet/pay-trip', 'POST', CLIENT3, { invoice_ref: 'INV-CAP2', amount: 500 });
  ok(r.status === 409 && r.body.code === 'INSUFFICIENT_FUNDS' && r.body.available_minor === 10000 && r.body.required_minor === 30000,
    'الرصيد ١٠٠ والطلب ٥٠٠ على فاتورة متبقيها ٣٠٠ ⇒ ٤٠٩ (المطلوب ٣٠٠ = سقف الفاتورة، المتاح ١٠٠)');
  ok(money(W.balance(acc3)) === 100 && db.prepare("SELECT COUNT(*) AS c FROM wallet_movements WHERE source_id='INV-CAP2'").get().c === 0,
    'بعد الـ٤٠٩: الرصيد ١٠٠ زي ما هو ومفيش حركة على الفاتورة');

  // ===== ٧) القيد المزدوج متوازن =====
  const entries = db.prepare('SELECT id, total FROM gl_entries').all();
  let badEntry = 0, twoLines = 0;
  for (const e of entries) {
    const ls = db.prepare('SELECT debit, credit FROM gl_lines WHERE entry_id=?').all(e.id);
    if (ls.length === 2) twoLines++;
    const d = Math.round(ls.reduce((a, x) => a + Number(x.debit), 0) * 100), c = Math.round(ls.reduce((a, x) => a + Number(x.credit), 0) * 100);
    if (d !== c) badEntry++;
  }
  ok(entries.length > 0 && twoLines === entries.length, 'كل حركة محفظة ليها قيد بسطرين في الـGL (' + twoLines + '/' + entries.length + ')');
  ok(badEntry === 0 && glBalanced(), 'كل قيد متوازن: مجموع المدين = مجموع الدائن (' + entries.length + ' قيد · ٠ غير متوازن)');
  const walletEntries = db.prepare("SELECT COUNT(*) AS c FROM gl_entries WHERE source='wallet'").get().c;
  ok(walletEntries === entries.length, 'كل قيود المحفظة مصدرها wallet (' + walletEntries + ')');
  const rev = db.prepare("SELECT COUNT(*) AS c FROM gl_lines WHERE account_code IN ('3000','3010','3020','3030','3040')").get().c;
  ok(rev === 0, 'الفلوس في المحفظة مش إيراد — صفر سطر على حسابات الإيراد');

  // ===== ٨) verify() بيقفل الشغل كله =====
  const v = W.verify({});
  ok(v.ok === true, 'verify(): كل الفحوص خضر (' + (v.checks ? v.checks.length : '?') + ' فحص)');

  console.log((fail === 0 ? 'OK ' : 'FAILED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
