'use strict';
// test/wallet-core.test.js — تيست مستقل لوحدة المحفظة (بنود ٢٥٠٦–٢٥٢٤)
// بيشتغل على قاعدة مؤقتة في الذاكرة، من غير الريبو ومن غير أي ملف على القرص.
//   node test/wallet-core.test.js
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
// جداول الـGL الموجودة في النظام — بنسخة مصغّرة بنفس الأعمدة اللي wallet.js بيكتب فيها
db.exec(`
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE gl_accounts (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_en TEXT, type TEXT NOT NULL DEFAULT 'asset',
  grp TEXT, parent_code TEXT, currency TEXT, is_bank INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 100, note TEXT, created_at TEXT);
CREATE TABLE gl_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, no TEXT UNIQUE, entry_date TEXT NOT NULL, memo TEXT, ref TEXT,
  source TEXT NOT NULL DEFAULT 'manual', status TEXT NOT NULL DEFAULT 'draft', reversal_of INTEGER, period TEXT,
  currency TEXT, total REAL NOT NULL DEFAULT 0, created_by TEXT, created_at TEXT, posted_by TEXT, posted_at TEXT,
  approved_by TEXT, approved_at TEXT, is_test INTEGER NOT NULL DEFAULT 0);
CREATE TABLE gl_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_id INTEGER NOT NULL, seq INTEGER NOT NULL DEFAULT 0,
  account_code TEXT NOT NULL, party_code TEXT, op_code TEXT, debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0, note TEXT);
CREATE TABLE fuel_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, period TEXT, amount_limit REAL,
  liter_limit REAL, per_fill_limit REAL, fills_per_day REAL, work_days TEXT, carry_over INTEGER, created_at TEXT, updated_at TEXT);
`);
// دليل الحسابات — بيحدده المحاسب. التيست بيحط الأكواد الافتراضية اللي wallet.js بيفترضها.
db.exec(`INSERT INTO gl_accounts(code,name,type,sort,created_at) VALUES
 ('1010','النقدية — كاش','asset',1010,'t'),('1020','النقدية — تحويل بنكي','asset',1020,'t'),
 ('1030','النقدية — إنستاباي','asset',1030,'t'),('1040','النقدية — شيك','asset',1040,'t'),
 ('1050','النقدية — محفظة إلكترونية','asset',1050,'t'),
 ('1100','العملاء','asset',1100,'t'),('1110','الموردين','liability',1110,'t'),('1130','مديونية عربيات','asset',1130,'t'),
 ('1210','وقود مدفوع مقدمًا','asset',1210,'t'),
 ('2110','أرصدة أطراف مقدمة — المحفظة الأم','liability',2110,'t'),('2111','أرصدة مقدمة — وقود','liability',2111,'t'),
 ('2112','أرصدة مقدمة — رسوم طريق','liability',2112,'t'),('2113','أرصدة مقدمة — خدمات ديزل','liability',2113,'t'),
 ('3000','إيرادات النقل','income',3000,'t'),('4000','تكلفة النقل','expense',4000,'t')`);
let T = '2026-12-27T10:00:00';
const stub = {
  db,
  now: () => T,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {},
};
const W = require('../wallet');
W.use(stub, require('./_wallet-gl-fake')(db));
W.ensure();

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('OK   ' + msg); } else { fail++; console.log('FAIL ' + msg); } }
function throws(fn, code, msg) {
  try { fn(); ok(false, msg + ' — مرّ من غير رفض'); }
  catch (e) { const s = String(e && (e.code || '')) + ' ' + String(e && e.message); ok(s.indexOf(code) >= 0, msg + ' [' + String(e && e.code) + ']'); }
}
const bal = (a) => W.balance(a.id);
const money = (m) => W.r2(m / W.MINOR);

// ---- بيانات مرجعية ----
ok(W.channels().length === 4, 'القنوات الأربعة بقت صفوف بيانات (main · fuel · toll · services)');
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)')
  .run('CASH', 'cash', 'خزينة', 'EGP', '1010', 10, T);
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)')
  .run('BANK-NBE', 'bank', 'بنك مصر', 'EGP', '1020', 20, T);
ok(W.methods().length === 6, 'وسائل الدفع صفوف بيانات: ٥ مزروعة من الدليل + بنك مصر = ٦');
W.ensure(); W.ensure();
ok(db.prepare("SELECT COUNT(*) AS c FROM pay_methods WHERE code='CASH'").get().c === 1, 'الزرع idempotent — CASH صف واحد بعد ensure() تاني وتالت');
ok(W.methods().length === 6, 'ensure() تاني وتالت مابيضيفوش وسائل دفع');
ok(db.prepare("SELECT gl_code FROM pay_methods WHERE code='INSTAPAY'").get().gl_code === '1030', 'الوسيلة المزروعة مربوطة بحسابها في الدليل (١٠٣٠)');

// ---- ١ شحن ----
const owner = W.partyAccount('owner', 'OWN1', 'main', null, 'EGP');
const r1 = W.topup({ party_type: 'owner', party_code: 'OWN1', amount_minor: 500000, method_code: 'CASH', created_by: 't', source_id: 'FT-0001' });
ok(money(bal(owner)) === 5000, 'شحن ٥٠٠٠ للمالك ⇒ الرصيد ٥٠٠٠');
ok(r1.movement_no === 'WM-000001', 'ترقيم الحركات متسلسل (WM-000001)');
const gl = db.prepare('SELECT * FROM gl_entries WHERE no=?').get('WM-' + r1.movement_no);
const lines = db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq').all(gl.id);
ok(lines.length === 2, 'كل حركة = سطرين في الـGL (قيد مزدوج)');
ok(lines[0].debit === 5000 && lines[1].credit === 5000, 'سطر مدين ٥٠٠٠ وسطر دائن ٥٠٠٠');
ok(lines[0].account_code === '1010' && lines[1].account_code === '2110', 'مدين الخزينة ١٠١٠ · دائن التزام المالك ٢١١٠');

// ---- ٢ توزيع على القنوات والعربية ----
const fuelCh = W.partyAccount('owner', 'OWN1', 'fuel', null, 'EGP');
const truck = W.partyAccount('owner', 'OWN1', 'fuel', 'T554', 'EGP');
W.transfer({ from_type: 'owner', from_code: 'OWN1', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', amount_minor: 200000, created_by: 't' });
W.transfer({ from_type: 'owner', from_code: 'OWN1', from_channel: 'fuel', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', to_truck: 'T554', amount_minor: 150000, created_by: 't' });
ok(money(bal(truck)) === 1500, 'محفظة العربية T554 = ١٥٠٠');
ok(money(bal(owner)) === 3000, 'المحفظة الأم ٣٠٠٠ بعد ما حوّلت ٢٠٠٠ لقناة الوقود');
ok(money(bal(fuelCh)) === 500, 'قناة الوقود ٥٠٠ بعد ما حوّلت ١٥٠٠ للعربية');
ok(money(W.subtreeBalance(owner.id)) === 5000, 'مجموع شجرة المالك = ٥٠٠٠ (التحويل الداخلي مش بيغيّر الإجمالي)');

// ---- ٣ تفويلة: العربية تدفع، والوقود المدفوع مقدمًا يزيد ----
const vendor = W.companyAccount('1110', 'EGP');
W.spend({ party_type: 'owner', party_code: 'OWN1', channel: 'fuel', truck_code: 'T554', credit: vendor, amount_minor: 50000, source_type: 'service_invoice', source_id: 'FF-0001', created_by: 't' });
ok(money(bal(truck)) === 1000, 'تفويلة ٥٠٠ ⇒ محفظة العربية ١٠٠٠');
ok(money(bal(vendor)) === 500, 'مديونية المورد = ٥٠٠ (التزام على ديزل، مش إيراد)');
ok(money(W.subtreeBalance(owner)) === 4500, 'شجرة المالك ٤٥٠٠ — الـ٥٠٠ خرجت من المحفظة لمورد');
ok(W.invariants().sum_minor === 0, 'اتزان القيد المزدوج: مجموع (اتجاه الحساب × رصيده) = صفر');

// ---- ٤ القيود ----
throws(() => W.spend({ party_type: 'owner', party_code: 'OWN1', channel: 'fuel', truck_code: 'T554', credit: vendor, amount_minor: 999999, created_by: 't' }), 'INSUFFICIENT_FUNDS', 'سحب أكبر من الرصيد');
throws(() => W.post({ debit: truck, credit: truck, amount_minor: 100, created_by: 't' }), 'SAME_ACCOUNT', 'الطرفين نفس الحساب');
throws(() => W.post({ debit: vendor, credit: owner, amount_minor: 0, created_by: 't' }), 'AMOUNT_INVALID', 'مبلغ صفر');
const usd = W.companyAccount('1010', 'USD');
throws(() => W.post({ debit: usd, credit: owner, amount_minor: 100, currency: 'EGP', created_by: 't' }), 'CURRENCY_MISMATCH', 'عملة مختلفة');
throws(() => db.prepare('UPDATE wallet_movements SET amount_minor=1 WHERE id=1').run(), 'LEDGER_IMMUTABLE', 'تعديل حركة مباشر في القاعدة');
throws(() => db.prepare('DELETE FROM wallet_movements WHERE id=1').run(), 'LEDGER_IMMUTABLE', 'حذف حركة مباشر في القاعدة');

// ---- ٥ حدود العربية (بيانات) ----
db.prepare('INSERT INTO fuel_limits(truck,period,amount_limit,per_fill_limit,created_at) VALUES(?,?,?,?,?)').run('T554', 'يومي', 1000, 800, T);
ok(W.truckLimits('T554').daily === 100000, 'الحد اليومي اتقرا من fuel_limits (١٠٠٠)');
throws(() => W.spend({ party_type: 'owner', party_code: 'OWN1', channel: 'fuel', truck_code: 'T554', credit: vendor, amount_minor: 90000, created_by: 't' }), 'LIMIT_PER_FILL', 'حركة أكبر من حد الحركة الواحدة');
throws(() => W.spend({ party_type: 'owner', party_code: 'OWN1', channel: 'fuel', truck_code: 'T554', credit: vendor, amount_minor: 60000, created_by: 't' }), 'LIMIT_DAILY', 'تجاوز الحد اليومي (٥٠٠ مستخدم + ٦٠٠)');

// ---- ٦ محفظة العميل + سداد فاتورة ----
const client = W.partyAccount('client', 'CLI9', 'main', null, 'EGP');
W.topup({ party_type: 'client', party_code: 'CLI9', amount_minor: 300000, method_code: 'BANK-NBE', created_by: 't', source_id: 'FT-0002' });
ok(money(bal(client)) === 3000, 'شحن العميل ٣٠٠٠');
const o1 = W.createOrder({ kind: 'payment', party_type: 'client', party_code: 'CLI9', amount_minor: 120000, invoice_ref: 'INV-77', purpose: 'سداد نقلة', ordered_by: 'CLI9' });
ok(o1.status === 'pending' && money(bal(client)) === 3000, 'طلب السحب معلّق ما بيحرّكش الرصيد');
const d1 = W.decideOrder({ order_no: o1.order_no, approve: true, by: 'finance', counter_gl: '1110' });
ok(d1.status === 'posted' && money(bal(client)) === 1800, 'اعتماد الطلب ⇒ الرصيد ١٨٠٠');
const mv = db.prepare('SELECT * FROM wallet_movements WHERE id=?').get(d1.movement_id);
ok(mv.invoice_ref === 'INV-77' && mv.ordered_by === 'CLI9' && mv.approved_by === 'finance', 'الحركة شايلة مرجع الفاتورة وأمر المالك والاعتماد');
throws(() => W.createOrder({ kind: 'payment', party_type: 'client', party_code: 'CLI9', amount_minor: 1000, ordered_by: 'CLI9' }), 'INVOICE_REF_REQUIRED', 'سحب بدون مرجع فاتورة');
throws(() => W.createOrder({ kind: 'payment', party_type: 'client', party_code: 'CLI9', amount_minor: 999999, invoice_ref: 'INV-88' }), 'INSUFFICIENT_FUNDS', 'طلب أكبر من الرصيد');
const o3 = W.createOrder({ kind: 'payment', party_type: 'client', party_code: 'CLI9', amount_minor: 50000, invoice_ref: 'INV-99' });
const before = money(bal(client));
W.decideOrder({ order_no: o3.order_no, approve: false, reason: 'مرفوض' });
ok(money(bal(client)) === before, 'الرفض ما بيحرّكش رصيد');

// ---- ٦ب حساب قيد ناقص ----
const ghost = W.accountFor({ class: 'company', gl_code: '9999', currency: 'EGP' });
throws(() => W.post({ debit: ghost, credit: owner, amount_minor: 100, created_by: 't' }), 'GL_ACCOUNT_MISSING', 'الترحيل على حساب مش موجود في دليل الحسابات');

// ---- ٧ التزام مش إيراد ----
const revenue = db.prepare("SELECT COUNT(*) AS c FROM gl_lines l JOIN gl_accounts a ON a.code=l.account_code WHERE a.type='income'").get();
ok(Number(revenue.c) === 0, 'مفيش أي سطر على حساب إيراد من حركات المحفظة');

// ---- ٨ الكاش (كاش) — بيتطابق مع الـview ----
const inv = W.invariants();
ok(inv.cache_mismatch === 0, 'الرصيد الكاش مطابق لمجموع الحركات في كل الحسابات');
ok(inv.sum_minor === 0, 'اتزان القيد المزدوج = صفر بعد كل الحركات');
const truckRows = db.prepare('SELECT * FROM v_truck_spend WHERE truck_code=?').all('T554');
ok(truckRows.length >= 1 && money(Number(truckRows[0].spent_minor)) === 500, 'مصروف العربية من الـview = ٥٠٠');

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
process.exit(fail ? 1 : 0);
