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
  issue_date TEXT, currency TEXT DEFAULT 'جنيه', total REAL NOT NULL DEFAULT 0, status TEXT DEFAULT 'صادرة', is_test INTEGER DEFAULT 0);
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL, at TEXT NOT NULL, amount REAL NOT NULL,
  currency TEXT DEFAULT 'جنيه', method TEXT, reference TEXT, note TEXT, received_by TEXT, voided_at TEXT, voided_by TEXT, void_reason TEXT, idem_key TEXT);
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
const ledgerRows = [];
const stub = { db, now: () => T, insert: (e, obj, user) => { if (e === 'ledger') { ledgerRows.push({ obj, user }); return ledgerRows.length; } return 0; },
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
  ok(r.status === 200 && r.body.skipped === true && cnt === 1 && money(W.balance(acc1)) === 600, 'نفس الفاتورة تاني (وهي مسددة) ⇒ مفيش حركة جديدة (حركة واحدة · skipped)');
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
  ok(money(W.balance(acc4)) === 700 && W.invoiceRemaining({ invoice_ref: 'INV-CAP' }).remaining_minor === 0,
    'المحفظة ٧٠٠ · والمتبقي على الفاتورة بقى صفر (الدفعة اتسجلت في invoice_payments)');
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

  // ===== ١٠) دفعة المحفظة تتسجل على الفاتورة (قرار محمد ٢٨/١٢ — اقتراح أ) =====
  W.topup({ party_type: 'client', party_code: 'CLI5', amount_minor: 100000, method_code: 'BANK-NBE', created_by: 'acc', source_id: 'FT-C5' });
  const CLIENT5 = { id: 7, role: 'portal', party: 'CLI5', username: 'cli5' };
  db.prepare("INSERT INTO invoices(invoice_no,party_code,issue_date,currency,total) VALUES('INV-W1','CLI5','2026-12-28','جنيه',300)").run();
  r = await call('wallet/pay-trip', 'POST', CLIENT5, { invoice_ref: 'INV-W1', amount: 300 });
  const pay1 = db.prepare("SELECT * FROM invoice_payments WHERE invoice_no='INV-W1'").all();
  ok(r.status === 200 && pay1.length === 1 && pay1[0].amount === 300 && pay1[0].method === 'محفظة إلكترونية' && pay1[0].reference === r.body.movement_no,
    'دفع ٣٠٠ من المحفظة على فاتورة ٣٠٠ ⇒ صف واحد في invoice_payments بوسيلة «محفظة إلكترونية» ومرجعه رقم الحركة (' + (pay1[0] && pay1[0].reference) + ')');
  ok(W.invoiceRemaining({ invoice_ref: 'INV-W1' }).remaining_minor === 0, 'المتبقي على الفاتورة بقى صفر');
  ok(db.prepare("SELECT status FROM invoices WHERE invoice_no='INV-W1'").get().status === 'مدفوعة', 'حالة الفاتورة بقت «مدفوعة» زي مسار الدفع العادي');
  ok(ledgerRows.some((x) => x.obj && x.obj.ref_no === r.body.movement_no && x.obj.net === 300 && x.obj.type === 'تحصيل من عميل'),
    'اتكتب سطر في الدفتر المشتق «تحصيل من عميل» ٣٠٠ بنفس رقم الحركة (كشف العميل بيشوفه)');
  const payCount = pay1.length;
  r = await call('wallet/pay-trip', 'POST', CLIENT5, { invoice_ref: 'INV-W1', amount: 300 });
  ok(r.status === 200 && r.body.skipped === true && db.prepare("SELECT COUNT(*) AS c FROM invoice_payments WHERE invoice_no='INV-W1'").get().c === payCount,
    'دفعة تانية على نفس الفاتورة ⇒ skipped ومفيش صف تاني (' + payCount + ' صف)');
  // عكس الحركة بقى «طلب + اعتماد رباعي» (قرار محمد ٢٨/١٢ · 281920301)
  const mvNo = pay1[0].reference;
  const ACC5 = W.partyAccount('client', 'CLI5', 'main', null, 'EGP');
  const balBeforeReq = money(W.balance(ACC5));
  r = await call('wallet/movements/' + mvNo + '/reverse', 'POST', FINU, { reason: 'اختبار طلب عكس دفعة محفظة' });
  const reqId = r.body.request_id;
  ok(r.status === 200 && r.body.status === 'معلق' && r.body.needs_approval === true, 'طلب العكس ⇒ معلّق (needs_approval) مش تنفيذ فوري');
  ok(money(W.balance(ACC5)) === balBeforeReq && W.invoiceRemaining({ invoice_ref: 'INV-W1' }).remaining_minor === 0 && String(db.prepare("SELECT voided_at FROM invoice_payments WHERE invoice_no='INV-W1'").get().voided_at || '') === '',
    'طلب معلّق ⇒ مفيش تغيير: الرصيد ' + balBeforeReq + ' والمتبقي ٠ والدفعة لسه مش ملغية');
  r = await call('wallet/movements/' + mvNo + '/reverse', 'POST', FINU, { reason: 'طلب تاني على نفس الحركة' });
  ok(r.status === 409 && r.body.code === 'REVERSAL_PENDING', 'طلب تاني على نفس الحركة وهو معلّق ⇒ ٤٠٩ REVERSAL_PENDING');
  r = await call('wallet/reversals/' + reqId + '/approve', 'POST', FINU, {});
  ok(r.status === 403 && r.body.code === 'FOUR_EYES', 'اعتماد الطلب من نفس اللي طلبه ⇒ ٤٠٣ FOUR_EYES');
  r = await call('wallet/reversals/' + reqId + '/approve', 'POST', { id: 9, role: 'acc_mgr', username: 'accmgr' }, {});
  const pay2 = db.prepare("SELECT * FROM invoice_payments WHERE invoice_no='INV-W1'").get();
  ok(r.status === 200 && r.body.status === 'معتمد' && r.body.voided_invoice_payments === 1 && String(pay2.voided_at || '').length > 0,
    'اعتماد من شخص تاني ⇒ حركة عكس + الدفعة اتلغت (voided_at متسجل)');
  ok(W.invoiceRemaining({ invoice_ref: 'INV-W1' }).remaining_minor === 30000, 'المتبقي رجع ٣٠٠ بعد الاعتماد');
  ok(money(W.balance(ACC5)) === 1000, 'الرصيد رجع ١٠٠٠ بعد الاعتماد');
  r = await call('wallet/reversals/' + reqId + '/approve', 'POST', { id: 9, role: 'acc_mgr', username: 'accmgr' }, {});
  ok(r.status === 409 && r.body.code === 'REVERSAL_NOT_PENDING', 'اعتماد نفس الطلب تاني ⇒ ٤٠٩ REVERSAL_NOT_PENDING');
  const mvTopup = db.prepare("SELECT movement_no FROM wallet_movements WHERE kind='topup' ORDER BY id DESC LIMIT 1").get().movement_no;
  const balBeforeReject = money(W.balance(ACC5));
  r = await call('wallet/movements/' + mvTopup + '/reverse', 'POST', FINU, { reason: 'طلب عكس شحن للاختبار' });
  const rejId = r.body.request_id;
  r = await call('wallet/reversals/' + rejId + '/reject', 'POST', { id: 9, role: 'acc_mgr', username: 'accmgr' }, { note: 'مرفوض للاختبار' });
  ok(r.status === 200 && r.body.status === 'مرفوض' && r.body.changed === false && money(W.balance(ACC5)) === balBeforeReject,
    'رفض الطلب ⇒ مفيش تغيير (الرصيد ' + balBeforeReject + ')');
  ok(db.prepare("SELECT COUNT(*) AS c FROM wallet_movements WHERE reversal_of IS NOT NULL").get().c === 1, 'حركة عكس واحدة بس في الدفتر (من الطلب المعتمد)');
  // فاتورة جزء نقدي + جزء محفظة
  db.prepare("INSERT INTO invoices(invoice_no,party_code,issue_date,currency,total) VALUES('INV-W2','CLI5','2026-12-28','جنيه',300)").run();
  db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency,method) VALUES('INV-W2','2026-12-28T02:30:00',100,'جنيه','كاش')").run();
  const bankBefore = db.prepare("SELECT COALESCE(SUM(debit),0)+COALESCE(SUM(credit),0) AS s FROM gl_lines WHERE account_code IN ('1010','1020','1030','1040','1050')").get().s;
  r = await call('wallet/pay-trip', 'POST', CLIENT5, { invoice_ref: 'INV-W2', amount: 200 });
  ok(r.status === 200 && r.body.applied === 200 && W.invoiceRemaining({ invoice_ref: 'INV-W2' }).remaining_minor === 0,
    'فاتورة ٣٠٠ اتسدد منها ١٠٠ كاش + ٢٠٠ محفظة ⇒ المتبقي صفر');
  // الكشف البنكي مابيتأثرش: مفيش أي سطر على حسابات النقدية/البنك من دفعات المحفظة
  const bankAfter = db.prepare("SELECT COALESCE(SUM(debit),0)+COALESCE(SUM(credit),0) AS s FROM gl_lines WHERE account_code IN ('1010','1020','1030','1040','1050')").get().s;
  ok(Number(bankAfter) === Number(bankBefore), 'الدفع من المحفظة مابيلمسش حسابات النقدية والبنك (' + bankBefore + ' → ' + bankAfter + ') — الكشف البنكي مابيتأثرش');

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
