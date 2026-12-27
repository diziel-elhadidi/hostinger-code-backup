'use strict';
// test/wallet-prepaid-exception.test.js — قرارات ٢٧/١٢: حارس ١٢١٠ بـ٤٠٩ + استثناء محمد المسجّل،
//   زرع وسائل الدفع، ترحيل رصيد fuel_wallets القديم، وسحب التفويلة من محفظة وقود المالك.
//   node test/wallet-prepaid-exception.test.js
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, kind TEXT, entity TEXT, code TEXT, summary TEXT);
CREATE TABLE gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', sort INTEGER NOT NULL DEFAULT 100, created_at TEXT);
CREATE TABLE gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT,
  source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT,
  currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
  account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
CREATE TABLE fuel_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, balance REAL NOT NULL DEFAULT 0, total_topup REAL NOT NULL DEFAULT 0, total_spend REAL NOT NULL DEFAULT 0);
INSERT INTO fuel_wallets(code,balance,total_topup,total_spend) VALUES('WALLET',0,0,0);
CREATE TABLE fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL,
  liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL);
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
let T = '2026-12-27T10:00:00';
const stub = { db, now: () => T,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {} };
const W = require('../wallet');
W.use(stub, require('./_wallet-gl-fake')(db));

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const throws = (fn, code, m) => { let e = null; try { fn(); } catch (x) { e = x; } ok(e && e.code === code, m + (e && e.code !== code ? ' [طلع ' + (e && e.code || e) + ']' : '')); return e; };
const money = (m) => W.r2(m / W.MINOR);

// ---- ١) زرع وسائل الدفع: مفيش METHOD_NOT_FOUND على قاعدة فاضية ----
W.ensure();
ok(W.methods().length === 5, 'وسائل الدفع اتزرعت ٥ صفوف من دليل الحسابات (مش METHOD_NOT_FOUND)');
const codes = W.methods().map((m) => m.code).join(',');
ok(codes === 'CASH,BANK,INSTAPAY,CHEQUE,EWALLET', 'الأكواد: ' + codes);
ok(W.methods().every((m) => ['1010', '1020', '1030', '1040', '1050'].includes(m.gl_code)), 'كل وسيلة على حساب خزينة حقيقي من الدليل');
let topup = null;
try { topup = W.postFuelTopup({ amount_minor: 50000, code: 'FT-1', created_by: 'it', approved_by: 'admin' }); } catch (e) { topup = e; }
ok(topup && !topup.code, 'شحن من غير تحديد وسيلة دفع بيشتغل بالافتراضي');

// ---- ٢) تجهيز: ١٢١٠ = ٥٠٠ · ومحفظة وقود المالك = ٢٠٠٠ ----
W.topup({ party_type: 'owner', party_code: 'OW1', amount_minor: 200000, method_code: 'CASH', created_by: 'it' });
W.postFuelDeposit({ owner_code: 'OW1', amount_minor: 200000, code: 'FD-1', method_code: 'CASH', created_by: 'it', approved_by: 'admin' });
ok(W.balance(W.partyAccount('owner', 'OW1', 'fuel', null, 'EGP')) === 200000, 'شحن محفظة وقود المالك ٢٠٠٠ بيدخل محفظة الوقود مباشرة (مش حساب الشركة)');
ok(W.fuelBalance() === 50000, 'وقود مدفوع مقدمًا ١٢١٠ = ٥٠٠');

// ---- ٣) تفويلة ٨٠٠ و١٢١٠ = ٥٠٠ ⇒ تترفض ٤٠٩ ----
db.prepare('INSERT INTO fuel_fills(code,date,truck,liters,price,total,odometer) VALUES(?,?,?,?,?,?,?)').run('FF-A', '2026-12-27', 'T1', 53.3, 15, 800, 1000);
const e409 = throws(() => W.postFuelFill({ truck_code: 'T1', owner_code: 'OW1', amount_minor: 80000, code: 'FF-A', occurred_at: '2026-12-27', created_by: 'it' }), 'PREPAID_SHORT', 'تفويلة أكبر من رصيد ١٢١٠ ⇒ PREPAID_SHORT');
ok(e409 && e409.status === 409 && e409.http === 409, 'الرفض بـ٤٠٩ (مش ٥٠٠)');
ok(e409 && /500/.test(e409.message) && /800/.test(e409.message) && /300/.test(e409.message), 'الرسالة فيها المتاح (500) والمطلوب (800) والناقص (300)');

// ---- ٤) استثناء بلا سبب مكتوب ⇒ مرفوض ----
throws(() => W.postFuelFill({ truck_code: 'T1', owner_code: 'OW1', amount_minor: 80000, code: 'FF-A', occurred_at: '2026-12-27', created_by: 'it', exception: { user_id: 3, by: 'mohamed', reason: '  ' } }), 'PREPAID_SHORT', 'استثناء بلا سبب ⇒ مرفوض');

// ---- ٥) استثناء من شخص مش مخوّل ⇒ مرفوض ----
throws(() => W.postFuelFill({ truck_code: 'T1', owner_code: 'OW1', amount_minor: 80000, code: 'FF-A', occurred_at: '2026-12-27', created_by: 'it', exception: { user_id: 777, by: 'someone', reason: 'محتاجينها' } }), 'PREPAID_SHORT', 'استثناء من غير محمد/المسمّى ⇒ مرفوض');

// ---- ٦) استثناء محمد بسبب ⇒ الحركة تتسجل + لوج + تنبيه ----
const exFill = W.postFuelFill({ truck_code: 'T1', owner_code: 'OW1', amount_minor: 80000, code: 'FF-A', occurred_at: '2026-12-27', created_by: 'it',
  exception: { user_id: 3, by: 'mohamed', reason: 'شحنة بترو اب لسه ما وصلتش والسواق على الطريق' } });
ok(exFill && exFill.prepaid_exception === true, 'الاستثناء بيسجل التفويلة (مش يرفضها)');
ok(W.fuelBalance() === 50000 - 80000, '١٢١٠ بقى -٣٠٠ (الاستثناء سمح بالسالب)');
const exRow = db.prepare("SELECT * FROM wallet_exceptions WHERE kind='prepaid_short'").get();
ok(!!exRow && exRow.user_id === 3 && /السواق/.test(exRow.reason), 'الاستثناء متسجل في wallet_exceptions بالسبب والرقم');
ok(!!db.prepare("SELECT 1 FROM alerts WHERE code='PREPAID_EXCEPTION'").get(), 'تنبيه للمحاسبة اتسجل في alerts');
const mvRow = db.prepare("SELECT * FROM wallet_movements WHERE source_type='fuel_fill' AND source_id='FF-A'").get();
ok(!!mvRow && /استثناء/.test(mvRow.memo), 'الحركة نفسها معلّمة إنها باستثناء');

// ---- ٧) verify(): السالب مغطّى باستثناء ⇒ الفحص يعدي ----
let v = W.verify();
ok(v.checks.find((c) => c.name.indexOf('رصيد الوقود المدفوع مقدمًا') === 0).ok === true, 'verify(): السالب مغطّى باستثناء مسجّل ⇒ الفحص عدّى');

// ---- ٨) سحب التفويلة من محفظة وقود المالك لما العربية فاضية ----
W.postFuelTopup({ amount_minor: 100000, code: 'FT-2', created_by: 'it', approved_by: 'admin' });   // ١٢١٠ = ٧٠٠
const truckAcct = W.fuelAccount('T2', 'OW1', 'EGP');
ok(W.balance(truckAcct) === 0, 'محفظة العربية T2 صفر (مفيش تحويل ليها)');
const t2 = W.postFuelFill({ truck_code: 'T2', owner_code: 'OW1', amount_minor: 30000, code: 'FF-T2', occurred_at: '2026-12-27', created_by: 'it' });
ok(t2 && t2.funded === 'wallet', 'التفويلة اتدفعت من محفظة وقود المالك من غير تحويل لكل عربية');
ok(W.balance(W.partyAccount('owner', 'OW1', 'fuel', null, 'EGP')) === 200000 - 80000 - 30000, 'رصيد قناة الوقود نزل ١١٠٠ (٨٠٠ + ٣٠٠) — العربية السالبة بتسحب من قناة مالكها');

// ---- ٩) ترحيل رصيد fuel_wallets القديم ----
db.prepare("UPDATE fuel_wallets SET balance=250").run();
const before1210 = W.fuelBalance();
ok(before1210 === 70000 - 30000, '١٢١٠ = ٧٠٠ − ٣٠٠ = ٤٠٠ قبل الترحيل');
const moved = W.migrateLegacyFuel(db);
ok(moved === 250, 'الترحيل شاف ٢٥٠ على fuel_wallets');
ok(W.fuelBalance() === before1210 + 25000, 'الرصيد القديم اتحوّل لحركة على ١٢١٠');
ok(W.migrateLegacyFuel(db) === null, 'الترحيل idempotent — تاني مرة مابيعملش حاجة');
ok(!!db.prepare("SELECT 1 FROM wallet_movements WHERE source_type='fuel_legacy'").get(), 'حركة الترحيل موجودة بـsource_type=fuel_legacy');
ok(W.verify().checks.find((c) => c.name.indexOf('رصيد محفظة الوقود القديم') === 0).ok === true, 'verify(): الرصيد القديم اتحوّل (مفيش فلوس سايبة المحفظة)');

// ---- ١٠) fuel.js بيصدّر wallet() اللي fueladmin بيناديها ----
const fuelSrc = fs.readFileSync(path.join(__dirname, '..', 'fuel.js'), 'utf8');
ok(/module\.exports = \{ wallet,/.test(fuelSrc), 'fuel.js بيصدّر wallet() — شاشة وقود الإدارة مابتقعش');

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
