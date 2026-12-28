'use strict';
// test/wallet-ledger.test.js — بند ٢٥١١ (القيد والكشف، مفيش احتساب مزدوج) + بند ٢٥٢٢ (دفتر حركات واحد)
//   node test/wallet-ledger.test.js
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
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT UNIQUE NOT NULL, op_code TEXT, party_code TEXT, issue_date TEXT, currency TEXT DEFAULT 'جنيه', total REAL NOT NULL DEFAULT 0, status TEXT DEFAULT 'صادرة', is_test INTEGER DEFAULT 0);
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL, at TEXT NOT NULL, amount REAL NOT NULL, currency TEXT DEFAULT 'جنيه', method TEXT, reference TEXT, note TEXT, received_by TEXT, voided_at TEXT, voided_by TEXT, void_reason TEXT, idem_key TEXT);
INSERT INTO invoices(invoice_no,party_code,issue_date,currency,total) VALUES('INV-77','CLI9','2026-12-27','جنيه',1200);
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
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('BANK-NBE', 'bank', 'بنك مصر', 'EGP', '1020', 20, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
const sumOn = (code) => { const r = db.prepare('SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM gl_lines WHERE account_code=?').get(code); return { d: Number(r.d), c: Number(r.c) }; };

// ---- ٢٥٢٢: دفتر واحد للعميل والوقود ----
W.topup({ party_type: 'client', party_code: 'CLI9', amount_minor: 300000, method_code: 'BANK-NBE', created_by: 'acc', source_id: 'FT-1' });
W.payInvoice({ party_code: 'CLI9', amount_minor: 120000, invoice_ref: 'INV-77', bol_no: 'BOL-77', created_by: 'acc' });
W.postFuelTopup({ amount_minor: 100000, code: 'FT-2', method_code: 'CASH', created_by: 'acc' });
// محفظة العربية لازم تكون متموّلة قبل التفويلة (قرار ٢٧/١٢: مفيش سولار بدون رصيد)
W.topup({ party_type: 'owner', party_code: 'OWN1', amount_minor: 50000, method_code: 'CASH', created_by: 'acc', source_id: 'FT-3' });
W.transfer({ from_type: 'owner', from_code: 'OWN1', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', amount_minor: 50000, created_by: 'acc' });
W.transfer({ from_type: 'owner', from_code: 'OWN1', from_channel: 'fuel', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', to_truck: 'T554', amount_minor: 50000, created_by: 'acc' });
W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 20000, code: 'FF-1', created_by: 'it' });

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%movement%'").all().map((r) => r.name);
ok(tables.length === 1 && tables[0] === 'wallet_movements', 'جدول حركات واحد بس في القاعدة (wallet_movements)');
const bySource = db.prepare('SELECT source_type, COUNT(*) c FROM wallet_movements GROUP BY source_type').all().reduce((m, r) => (m[r.source_type] = r.c, m), {});
ok(bySource.topup_request >= 1 && bySource.trip_invoice === 1 && bySource.fuel_topup === 1 && bySource.fuel_fill === 1,
  'محفظة العميل (شحن + سداد) ومحفظة الوقود (شحن + تفويلة) في نفس الجدول');

// ---- ٢٥١١: كل حركة قيد مزدوج ----
const mv = db.prepare('SELECT COUNT(*) c FROM wallet_movements').get().c;
const entries = db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE source='wallet'").get().c;
ok(Number(mv) === Number(entries), 'عدد الحركات = عدد القيود (' + mv + ')');
const linesOk = db.prepare("SELECT COUNT(*) c FROM (SELECT entry_id FROM gl_lines GROUP BY entry_id HAVING COUNT(*)<>2)").get().c;
ok(Number(linesOk) === 0, 'كل قيد بسطرين بالظبط');

// ---- مفيش احتساب مزدوج ----
const cli = W.partyAccount('client', 'CLI9', 'main', null, 'EGP');
const walletBal = money(W.balance(cli));
const ar = sumOn('1100');
ok(walletBal === 1800, 'محفظة العميل ١٨٠٠ (التزام على ديزل)');
ok(ar.c === 1200 && ar.d === 0, 'مديونية العملاء اتقفلت ١٢٠٠ — الفاتورة اتسددت مش اتسجلت تاني');
ok(walletBal + ar.c === 3000, 'الفلوس اللي دخلت ٣٠٠٠ = ١٨٠٠ في المحفظة + ١٢٠٠ سداد — مفيش احتساب مرتين');
ok(sumOn('3000').c === 0, 'مفيش إيراد اتسجل من أي حركة محفظة');

// ---- الفحص الشامل ----
let v = W.verify();
ok(v.ok && v.failed === 0, 'verify(): الكتاب سليم — ' + v.checks.length + ' فحص كلهم عدّوا');

// ---- الفحص بيمسك الغلط ----
db.prepare("INSERT INTO wallet_movements(movement_no,occurred_at,kind,currency,amount_minor,debit_account_id,credit_account_id,source_type,status,created_by,created_at) VALUES('WM-BAD','2026-12-27','adjust','EGP',100,1,2,'manual','posted','x','x')").run();
v = W.verify();
ok(!v.ok && v.checks.find((c) => c.name.indexOf('قيد في gl_entries') >= 0 && !c.ok), 'verify() بيمسك حركة بدون قيد');

// سطر إيراد مدسوس في قيد محفظة
const anyEntry = db.prepare("SELECT id FROM gl_entries WHERE source='wallet' LIMIT 1").get();
db.prepare('INSERT INTO gl_lines(entry_id,seq,account_code,debit,credit) VALUES(?,?,?,?,?)').run(anyEntry.id, 9, '3000', 10, 0);
v = W.verify();
ok(!v.ok && v.checks.find((c) => c.name.indexOf('إيراد') >= 0 && !c.ok), 'verify() بيمسك سطر إيراد جوه قيد محفظة');

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
process.exit(fail ? 1 : 0);
