'use strict';
// test/wallet-fuel.test.js — جسر الوقود: من `fuel_wallets.balance` لحركات (بند ٢٥١٤)
//   node test/wallet-fuel.test.js
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'asset', sort INTEGER NOT NULL DEFAULT 100, created_at TEXT);
CREATE TABLE gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT,
  source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT,
  currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT, approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
  account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
CREATE TABLE fuel_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, period TEXT, amount_limit REAL, liter_limit REAL, per_fill_limit REAL, fills_per_day REAL, work_days TEXT, carry_over INTEGER, created_at TEXT, updated_at TEXT);
CREATE TABLE fuel_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, balance REAL NOT NULL DEFAULT 0, balance_at TEXT, total_topup REAL NOT NULL DEFAULT 0, total_spend REAL NOT NULL DEFAULT 0);
INSERT INTO fuel_wallets(code,balance,total_topup,total_spend) VALUES('WALLET',0,0,0);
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
W.use(stub, require('./_wallet-gl-fake')(db)); W.ensure();
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('CASH', 'cash', 'خزينة', 'EGP', '1010', 10, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
const sumOn = (code) => { const r = db.prepare('SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(credit),0) AS c FROM gl_lines WHERE account_code=?').get(code); return { d: Number(r.d), c: Number(r.c) }; };

// ---- ١ شحن محفظة الوقود (بترو اب) ----
W.postFuelTopup({ amount_minor: 300000, code: 'FT-0001', method_code: 'CASH', created_by: 'it', approved_by: 'admin' });
ok(money(W.fuelBalance()) === 3000, 'شحن ٣٠٠٠ ⇒ وقود مدفوع مقدمًا ٣٠٠٠');
ok(sumOn('1210').d === 3000, 'الـGL: مدين ١٢١٠ (وقود مدفوع مقدمًا) ٣٠٠٠');
ok(sumOn('1010').c === 3000, 'الـGL: دائن ١٠١٠ (خزينة) ٣٠٠٠');

// ---- ٢ تفويلة برصيد صفر: بتروح على حساب المالك ----
let rejected = null;
try { W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 50000, code: 'FF-0001', created_by: 'it' }); }
catch (e) { rejected = e; }
ok(rejected && rejected.code === 'INSUFFICIENT_FUNDS', 'تفويلة ورصيد العربية صفر ⇒ مرفوضة (مفيش سولار بدون رصيد)');
ok(money(W.fuelBalance()) === 3000, 'وقود مدفوع مقدمًا زي ما هو ٣٠٠٠ — مفيش حركة اتسجلت');
ok(sumOn('1130').d === 0, 'الـGL: صفر على مديونية العربيات — مفيش تحميل على حساب المالك');
ok(db.prepare('SELECT COUNT(*) c FROM wallet_movements').get().c === 1, 'الحركات: الشحن بس — التفويلة المرفوضة ما سجلتش سطر');

// ---- ٣ تمويل محفظة العربية ثم تفويلة من المحفظة ----
W.topup({ party_type: 'owner', party_code: 'OWN1', amount_minor: 100000, method_code: 'CASH', created_by: 'it' });
W.transfer({ from_type: 'owner', from_code: 'OWN1', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', amount_minor: 100000, created_by: 'it' });
W.transfer({ from_type: 'owner', from_code: 'OWN1', from_channel: 'fuel', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', to_truck: 'T554', amount_minor: 100000, created_by: 'it' });
const truck = W.fuelAccount('T554', 'OWN1', 'EGP');
ok(money(W.balance(truck.id)) === 1000, 'محفظة وقود العربية T554 = ١٠٠٠');
const f2 = W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 30000, code: 'FF-0002', created_by: 'it' });
ok(f2.funded === 'wallet', 'تفويلة ٣٠٠ اتدفعت من محفظة العربية');
ok(money(W.balance(truck.id)) === 700, 'محفظة العربية ٧٠٠ بعد التفويلة');
ok(money(W.fuelBalance()) === 2700, 'وقود مدفوع مقدمًا ٢٧٠٠ — الرصيد بقى مجموع حركات (٣٠٠٠ − ٣٠٠)');

// ---- ٣ب بديل أعمدة fuel_wallets المحفوظة ----
const st = W.fuelStats();
ok(money(st.balance_minor) === 2700 && money(st.topup_minor) === 3000 && money(st.spend_minor) === 300,
  'fuelStats بديلة balance/total_topup/total_spend: ٢٧٠٠ = ٣٠٠٠ − ٣٠٠');

// ---- ٣ج تفويلة جزئية: رصيد ٧٠٠ وتفويلة ٩٠٠ ⇒ مرفوضة كلها ----
let partial = null;
try { W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 90000, code: 'FF-0003', created_by: 'it' }); }
catch (e) { partial = e; }
ok(partial && partial.code === 'INSUFFICIENT_FUNDS', 'تفويلة أكبر من الرصيد ⇒ مرفوضة كلها');
ok(money(W.balance(truck)) === 700, 'الرصيد ما اتخصمش جزئيًا — ٧٠٠ زي ما هو');
ok(money(W.fuelBalance()) === 2700, 'وقود مدفوع مقدمًا ما اتلمسش — ٢٧٠٠');

// ---- ٤ مفيش سالب ----
ok(money(W.balance(truck)) === 700, 'المحفظة ما نزلتش تحت الصفر بعد كل المحاولات');

// ---- ٥ الجدول القديم ما اتلمسش ----
const legacy = db.prepare("SELECT balance FROM fuel_wallets WHERE code='WALLET'").get();
ok(Number(legacy.balance) === 0, 'fuel_wallets.balance القديم ما اتكتبش عليه (٠ زي ما هو)');

// ---- ٦ الاتزان ----
ok(W.invariants().sum_minor === 0, 'اتزان القيد المزدوج: مجموع (اتجاه الحساب × رصيده) = صفر');
const glBal = db.prepare('SELECT COALESCE(SUM(debit),0) AS d, COALESCE(SUM(credit),0) AS c FROM gl_lines').get();
ok(Math.abs(Number(glBal.d) - Number(glBal.c)) < 0.001, 'الـGL متوازن: مجموع المدين = مجموع الدائن');
ok(W.invariants().cache_mismatch === 0, 'الرصيد الكاش مطابق للـview');

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
process.exit(fail ? 1 : 0);
