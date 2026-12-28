'use strict';
// test/wallet-statement.test.js — كشف المحفظة والاسترداد (بند ٢٥١٠ · ٢٥١١)
//   node test/wallet-statement.test.js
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
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT UNIQUE NOT NULL, op_code TEXT, party_code TEXT, issue_date TEXT, currency TEXT DEFAULT 'جنيه', total REAL NOT NULL DEFAULT 0, status TEXT DEFAULT 'صادرة', is_test INTEGER DEFAULT 0);
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL, at TEXT NOT NULL, amount REAL NOT NULL, currency TEXT DEFAULT 'جنيه', method TEXT, reference TEXT, note TEXT, received_by TEXT, voided_at TEXT, voided_by TEXT, void_reason TEXT, idem_key TEXT);
INSERT INTO invoices(invoice_no,party_code,issue_date,currency,total) VALUES('INV-90','CLI9','2026-12-27','جنيه',400),('INV-91','CLI9','2026-12-27','جنيه',1000000);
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
let T = '2026-12-27T09:00:00';
const stub = { db, now: () => T,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {} };
const W = require('../wallet');
W.use(stub, require('./_wallet-gl-fake')(db)); W.ensure();
const ins = (c, k, l, gl, s) => db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run(c, k, l, 'EGP', gl, s, T);
ins('CASH', 'cash', 'خزينة', '1010', 10);
ins('BANK-NBE', 'bank', 'بنك مصر', '1020', 20);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
function throws(fn, code, msg) { try { fn(); ok(false, msg + ' — مرّ'); } catch (e) { const s = String(e && e.code) + ' ' + String(e && e.message); ok(s.indexOf(code) >= 0, msg + ' [' + (e && e.code) + ']'); } }

const cli = W.partyAccount('client', 'CLI9', 'main', null, 'EGP');
const ar = W.companyAccount('1100', 'EGP');

// ١٠:٠٠ شحن ٣٠٠٠ نقدًا
W.topup({ party_type: 'client', party_code: 'CLI9', amount_minor: 300000, method_code: 'CASH', created_by: 'u1', occurred_at: '2026-12-20T10:00:00', source_id: 'FT-1' });
// ١١:٠٠ سداد فاتورة ١٢٠٠
W.spend({ party_type: 'client', party_code: 'CLI9', credit: ar, amount_minor: 120000, created_by: 'u2', occurred_at: '2026-12-21T11:00:00', source_type: 'trip_invoice', source_id: 'BOL-77', invoice_ref: 'INV-77' });
// ١٢:٠٠ استرداد ٥٠٠ على البنك
W.refund({ party_type: 'client', party_code: 'CLI9', amount_minor: 50000, method_code: 'BANK-NBE', created_by: 'fin', approved_by: 'fin', occurred_at: '2026-12-22T12:00:00', source_id: 'RF-1' });

ok(money(W.balance(cli)) === 1300, 'الرصيد النهائي ١٣٠٠ = ٣٠٠٠ − ١٢٠٠ − ٥٠٠');
// قرار محمد ٢٨/١٢: الاسترداد يرجع على نفس وسيلة آخر شحن (الشحن هنا كاش) — مش على وسيلة يختارها الطلب
const cashLine = db.prepare("SELECT * FROM gl_lines WHERE account_code='1010' ORDER BY id DESC LIMIT 1").get();
const bankAfterRefund = db.prepare("SELECT COALESCE(SUM(credit),0) AS c FROM gl_lines WHERE account_code='1020'").get().c;
ok(cashLine && cashLine.credit === 500, 'الاسترداد (طلبه على البنك) رجع على الكاش ١٠١٠ بـ٥٠٠ — نفس وسيلة آخر شحن');
ok(Number(bankAfterRefund) === 0, 'مفيش أي دائن على البنك ١٠٢٠ من الاسترداد');

// ---- الكشف ----
const st = W.statement(cli, { from: '2026-12-01', to: '2026-12-31' });
ok(st.lines.length === 3, 'الكشف فيه ٣ حركات');
ok(money(st.opening_minor) === 0, 'الرصيد الافتتاحي صفر');
ok(money(st.closing_minor) === 1300, 'الرصيد الختامي ١٣٠٠');
ok(money(st.lines[0].balance_minor) === 3000 && money(st.lines[1].balance_minor) === 1800 && money(st.lines[2].balance_minor) === 1300, 'الرصيد الجاري صح بعد كل سطر (٣٠٠٠ · ١٨٠٠ · ١٣٠٠)');
ok(st.lines[1].invoice_ref === 'INV-77' && st.lines[1].source_id === 'BOL-77', 'سطر السداد شايل مرجع الفاتورة والبوليصة');

// كشف بفترة متأخرة: الافتتاحي لازم يبقى ٣٠٠٠
const st2 = W.statement(cli, { from: '2026-12-21', to: '2026-12-31' });
ok(money(st2.opening_minor) === 3000 && st2.lines.length === 2, 'كشف من ٢١/١٢: افتتاحي ٣٠٠٠ وسطرين');

// ---- سداد فاتورة من المحفظة (بند ٢٥٠٩) ----
const before = money(W.balance(cli));
W.payInvoice({ party_code: 'CLI9', amount_minor: 40000, invoice_ref: 'INV-90', bol_no: 'BOL-90', created_by: 'u3', occurred_at: '2026-12-23T09:00:00' });
ok(money(W.balance(cli)) === before - 400, 'سداد ٤٠٠ من المحفظة على فاتورة ⇒ الرصيد نقص ٤٠٠');
const arRows = db.prepare("SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM gl_lines WHERE account_code='1100'").get();
ok(Number(arRows.c) === 1200 + 400, 'مديونية العملاء اتقفلت بـ١٦٠٠ (١٢٠٠ + ٤٠٠) — مش إيراد جديد');
const piRow = db.prepare("SELECT * FROM wallet_movements WHERE invoice_ref='INV-90'").get();
ok(piRow && piRow.source_id === 'BOL-90', 'حركة السداد شايلة رقم الفاتورة والبوليصة');
throws(() => W.payInvoice({ party_code: 'CLI9', amount_minor: 99999999, invoice_ref: 'INV-91' }), 'INSUFFICIENT_FUNDS', 'سداد أكبر من رصيد المحفظة');

// ---- الاسترداد ----
throws(() => W.refund({ party_type: 'client', party_code: 'CLI9', amount_minor: 999999, method_code: 'CASH', created_by: 'x' }), 'INSUFFICIENT_FUNDS', 'استرداد أكبر من الرصيد');

// ---- استرداد عن طريق طلب باعتماد ----
const balBefore = money(W.balance(cli));
const o = W.createOrder({ kind: 'refund', party_type: 'client', party_code: 'CLI9', amount_minor: 30000, method_code: 'BANK-NBE', ordered_by: 'CLI9' });
ok(o.status === 'pending' && money(W.balance(cli)) === balBefore, 'طلب استرداد معلّق ما بيحرّكش رصيد');
const d = W.decideOrder({ order_no: o.order_no, approve: true, by: 'fin' });
ok(d.status === 'posted' && money(W.balance(cli)) === balBefore - 300, 'اعتماد الاسترداد ⇒ الرصيد نقص ٣٠٠');
const lastCash = db.prepare("SELECT * FROM gl_lines WHERE account_code='1010' ORDER BY id DESC LIMIT 1").get();
ok(lastCash && lastCash.credit === 300, 'الاسترداد المعتمد دائن الكاش ٣٠٠ (نفس وسيلة آخر شحن — مش حساب الموردين)');

// ---- الاتزان ----
ok(W.invariants().sum_minor === 0, 'اتزان القيد المزدوج = صفر');
ok(W.invariants().cache_mismatch === 0, 'الرصيد الكاش مطابق للـview');

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
process.exit(fail ? 1 : 0);
