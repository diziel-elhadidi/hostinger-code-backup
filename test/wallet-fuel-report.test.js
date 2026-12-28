'use strict';
// test/wallet-fuel-report.test.js — تقارير الوقود من wallet_movements (قرار محمد ٢٧/١٢) + health()
//   node test/wallet-fuel-report.test.js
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
W.ensure();
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('CASH', 'cash', 'خزينة', 'EGP', '1010', 10, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const fill = (code, date, truck, liters, price, total, odo) => db.prepare('INSERT INTO fuel_fills(code,date,truck,liters,price,total,odometer) VALUES(?,?,?,?,?,?,?)').run(code, date, truck, liters, price, total, odo);

// ---- ١) health() قبل أي شغل ----
ok(W.health().ok === true && W.health().installed === true, 'health() بعد ensure ⇒ ok:true / installed:true');
ok(W.health().error === null, 'health() مفيش خطأ تثبيت');

// ---- ٢) شحن ١٠٠٠ ج ----
W.postFuelTopup({ amount_minor: 200000, code: 'FT-0001', method_code: 'CASH', created_by: 'it', approved_by: 'admin' });
let r = W.fuelReport({ from: '2026-12-01', to: '2026-12-31' });
ok(r.total === 0, 'شحن لوحده مش مصروف ⇒ تقرير ديسمبر = ٠');
ok(W.fuelBalance() === 200000, 'وقود مدفوع مقدمًا ١٢١٠ = ٢٠٠٠ بعد الشحن');

// ---- ٣) تمويل محفظة المالك ثم العربية، بعدها تفويلة ٣٠٠ ج على T1 (٢٠ لتر) ----
W.topup({ party_type: 'owner', party_code: 'OW1', amount_minor: 200000, method_code: 'CASH', created_by: 'it' });
W.transfer({ from_type: 'owner', from_code: 'OW1', to_type: 'owner', to_code: 'OW1', to_channel: 'fuel', amount_minor: 200000, created_by: 'it' });
W.transfer({ from_type: 'owner', from_code: 'OW1', from_channel: 'fuel', to_type: 'owner', to_code: 'OW1', to_channel: 'fuel', to_truck: 'T1', amount_minor: 100000, created_by: 'it' });
W.transfer({ from_type: 'owner', from_code: 'OW1', from_channel: 'fuel', to_type: 'owner', to_code: 'OW1', to_channel: 'fuel', to_truck: 'T2', amount_minor: 60000, created_by: 'it' });
fill('FF-0001', '2026-12-20', 'T1', 20, 15, 300, 1000);
W.postFuelFill({ truck_code: 'T1', owner_code: 'OW1', amount_minor: 30000, code: 'FF-0001', occurred_at: '2026-12-20', created_by: 'it' });
r = W.fuelReport({ from: '2026-12-01', to: '2026-12-31' });
ok(r.total === 300, 'تقرير ديسمبر = ٣٠٠ من wallet_movements');
ok(r.rows.length === 1 && r.rows[0].truck_code === 'T1', 'التقرير مجمّع على العربية T1');
ok(r.rows[0].liters === 20, 'اللترات (٢٠) من fuel_fills — الكمية مصدرها سجل التعبئة');
ok(r.rows[0].fills === 1, 'عدد التعبئات ١ من الحركات');

// ---- ٤) صف في fuel_fills بلا حركة: الرقم ما يتأثرش (مصدر واحد للفلوس) ----
fill('FF-0002', '2026-12-21', 'T1', 100, 15, 9999, 1100);
r = W.fuelReport({ from: '2026-12-01', to: '2026-12-31' });
ok(r.total === 300, 'تفويلة يتيمة بـ٩٩٩٩ ج مش بتغيّر رقم الفلوس (مفيش قراءة من fuel_fills.total)');
ok(r.rows[0].liters === 120, 'بس اللترات بتحسب كل صفوف fuel_fills (١٢٠) — الكمية مش فلوس');

// ---- ٥) الحارس بيمسك التفويلة اليتيمة ----
const v = W.verify();
const chk = (n) => v.checks.find((c) => c.name === n);
ok(chk('كل تفويلة ليها حركة').ok === false, 'verify(): «كل تفويلة ليها حركة» فشل بسبب FF-0002');
ok(v.ok === false, 'verify() ككل فاشل — يعني البوابة هتمنع النشر');
db.prepare("DELETE FROM fuel_fills WHERE code='FF-0002'").run();
ok(W.verify().checks.find((c) => c.name === 'كل تفويلة ليها حركة').ok === true, 'بعد شيل اليتيمة الحارس عدّى');

// ---- ٦) فلترة بالفترة والعربية ----
fill('FF-0003', '2026-11-30', 'T1', 10, 15, 150, 900);
W.postFuelFill({ truck_code: 'T1', owner_code: 'OW1', amount_minor: 15000, code: 'FF-0003', occurred_at: '2026-11-30', created_by: 'it' });
fill('FF-0004', '2026-12-05', 'T2', 40, 15, 600, 2000);
W.postFuelFill({ truck_code: 'T2', owner_code: 'OW1', amount_minor: 60000, code: 'FF-0004', occurred_at: '2026-12-05', created_by: 'it' });
ok(W.fuelReport({ from: '2026-12-01', to: '2026-12-31' }).total === 900, 'ديسمبر = ٣٠٠ + ٦٠٠ = ٩٠٠');
ok(W.fuelReport({ from: '2026-11-01', to: '2026-11-30' }).total === 150, 'نوفمبر = ١٥٠ (الحركة اللي يوم ٣٠/١١)');
ok(W.fuelReport({ from: '2026-12-01', to: '2026-12-31', truck_code: 'T2' }).total === 600, 'فلتر العربية T2 = ٦٠٠');
ok(W.fuelReport({ from: '2026-12-01', to: '2026-12-31', truck_code: 'T9' }).total === 0, 'عربية مالهاش تعبئات = ٠');

// ---- ٧) الرصيد لسه = مجموع الحركات ----
const t1 = W.fuelAccount('T1', 'OW1', 'EGP');
ok(W.balance(t1.id) === 100000 - 30000 - 15000, 'محفظة وقود T1 = ١٠٠٠ − ٣٠٠ − ١٥٠ = ٥٥٠ (من الحركات)');
console.log("fuelStats =", JSON.stringify(W.fuelStats()));
ok(true, "طبع");
ok(W.verify().ok === true, 'verify() سليم بعد كل الحركات');
ok(W.fuelReport({ from: '2026-12-01', to: '2026-12-31' }).total === 900 && W.verify().ok === true, 'تقرير الفلوس = الحركات = ٩٠٠ والفحص سليم');

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
