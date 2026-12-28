'use strict';
// test/wallet-items-2517-2523.test.js — دليل إقفال بنود المحفظة الأم بالأسماء
//   WALLET-MOTHER · WALLET-PARTY-TYPES · WALLET-CHANNELS · WALLET-TRUCK
//   WALLET-PAY-SERVICES · WALLET-SINGLE-LEDGER · WALLET-INVARIANTS
//   node test/wallet-items-2517-2523.test.js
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
-- دليل الحسابات بالأكواد المعتمدة (SEED في gl.js بعد الإضافة)
INSERT INTO gl_accounts(code,name,type,sort,created_at) VALUES
 ('1010','النقدية — كاش','asset',1010,'t'),('1020','النقدية — تحويل بنكي','asset',1020,'t'),
 ('1030','النقدية — إنستاباي','asset',1030,'t'),('1040','النقدية — شيك','asset',1040,'t'),
 ('1050','النقدية — محفظة إلكترونية','asset',1050,'t'),
 ('1100','العملاء','asset',1100,'t'),('1110','الموردين','liability',1110,'t'),('1130','مديونية عربيات','asset',1130,'t'),
 ('1210','وقود مدفوع مقدمًا','asset',1210,'t'),
 ('2110','أرصدة أطراف مقدمة — المحفظة الأم','liability',2110,'t'),('2111','أرصدة مقدمة — وقود','liability',2111,'t'),
 ('2112','أرصدة مقدمة — رسوم طريق','liability',2112,'t'),('2113','أرصدة مقدمة — خدمات ديزل','liability',2113,'t'),
 ('3000','إيرادات النقل','income',3000,'t');
`);
let T = '2026-12-27T10:00:00';
const stub = { db, now: () => T,
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (x) {} throw e; } },
  audit: () => {}, bump: () => {} };
const W = require('../wallet');
W.use(stub, require('./_wallet-gl-fake')(db)); W.ensure();
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('CASH', 'cash', 'خزينة', 'EGP', '1010', 10, T);
db.prepare('INSERT OR IGNORE INTO pay_methods(code,kind,label,currency,gl_code,requires_proof,active,sort,created_at) VALUES(?,?,?,?,?,1,1,?,?)').run('BANK', 'bank', 'تحويل بنكي', 'EGP', '1020', 20, T);

let pass = 0, fail = 0;
const ok = (c, m) => { c ? (pass++, console.log('OK   ' + m)) : (fail++, console.log('FAIL ' + m)); };
const money = (m) => W.r2(m / W.MINOR);
function throws(fn, code, msg) { try { fn(); ok(false, msg + ' — مرّ'); } catch (e) { const s = String(e && e.code) + ' ' + String(e && e.message); ok(s.indexOf(code) >= 0, msg + ' [' + (e && e.code) + ']'); } }

// ===================== WALLET-MOTHER (٢٥١٧) =====================
const own = W.partyAccount('owner', 'OWN1', 'main', null, 'EGP');
const chans = ['fuel', 'toll', 'services'].map((ch) => W.partyAccount('owner', 'OWN1', ch, null, 'EGP'));
ok(own && own.class === 'party' && own.channel === 'main', 'WALLET-MOTHER: محفظة أم للمالك');
ok(chans.every((a) => a.parent_id === own.id), 'WALLET-MOTHER: القنوات التلاتة تحت المحفظة الأم');
W.topup({ party_type: 'owner', party_code: 'OWN1', amount_minor: 900000, method_code: 'CASH', created_by: 'acc' });
W.transfer({ from_type: 'owner', from_code: 'OWN1', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', amount_minor: 300000, created_by: 'acc' });
ok(money(W.subtreeBalance(own)) === 9000, 'WALLET-MOTHER: مجموع الشجرة ٩٠٠٠ بعد التوزيع على القناة');

// ===================== WALLET-PARTY-TYPES (٢٥١٨) =====================
const types = ['owner', 'agent', 'client', 'driver'].map((t) => W.partyAccount(t, 'X-' + t, 'main', null, 'EGP'));
ok(types.length === 4 && new Set(types.map((a) => a.party_type)).size === 4, 'WALLET-PARTY-TYPES: الأربعة أنواع (مالك · وكيل · عميل · سواق) لكل واحد محفظة');
throws(() => W.partyAccount('supplier', 'X-1', 'main', null, 'EGP'), 'CHECK', 'WALLET-PARTY-TYPES: نوع طرف غلط مرفوض');

// ===================== WALLET-CHANNELS (٢٥١٩) =====================
db.prepare('INSERT INTO wallet_channels(code,name_ar,name_en,gl_code,sort,active,created_at) VALUES(?,?,?,?,?,1,?)').run('insurance', 'تأمين', 'Insurance', null, 50, T);
W.setGlMap({ wallet_insurance: '2113' });
const ins = W.partyAccount('owner', 'OWN1', 'insurance', null, 'EGP');
W.transfer({ from_type: 'owner', from_code: 'OWN1', to_type: 'owner', to_code: 'OWN1', to_channel: 'insurance', amount_minor: 50000, created_by: 'acc' });
ok(money(W.balance(ins)) === 500, 'WALLET-CHANNELS: قناة جديدة اشتغلت بصف بيانات + كود حساب — صفر تغيير في الكود');
ok(W.channels().length === 5, 'WALLET-CHANNELS: القنوات بتيجي من الجدول (٥ بعد الإضافة)');

// ===================== WALLET-TRUCK (٢٥٢٠) =====================
// ٢٧/١٢: التفويلة بتصرف من وقود ديزل المدفوع مقدمًا (١٢١٠) — لازم يكون متشحن الأول
W.postFuelTopup({ amount_minor: 300000, code: 'FT-SEED', method_code: 'CASH', created_by: 'it', approved_by: 'admin' });
const truck = W.fuelAccount('T554', 'OWN1', 'EGP');
ok(truck.truck_code === 'T554' && truck.parent_id === chans[0].id, 'WALLET-TRUCK: محفظة العربية تحت قناة الوقود بتاعة المالك');
W.transfer({ from_type: 'owner', from_code: 'OWN1', from_channel: 'fuel', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', to_truck: 'T554', amount_minor: 200000, created_by: 'acc' });
db.prepare('INSERT INTO fuel_limits(truck,period,amount_limit,per_fill_limit,created_at) VALUES(?,?,?,?,?)').run('T554', 'يومي', 1000, 800, T);
ok(money(W.balance(truck)) === 2000, 'WALLET-TRUCK: العربية اتمولت ٢٠٠٠');
throws(() => W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 90000, code: 'FF-X', created_by: 'it' }), 'LIMIT_PER_FILL', 'WALLET-TRUCK: حد الحركة الواحدة');
W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 50000, code: 'FF-Y1', created_by: 'it' });
throws(() => W.postFuelFill({ truck_code: 'T554', owner_code: 'OWN1', amount_minor: 60000, code: 'FF-Y2', created_by: 'it' }), 'LIMIT_DAILY', 'WALLET-TRUCK: الحد اليومي (٥٠٠ مستخدم + ٦٠٠)');
const truck2 = W.fuelAccount('T555', 'OWN1', 'EGP');
W.transfer({ from_type: 'owner', from_code: 'OWN1', from_channel: 'fuel', to_type: 'owner', to_code: 'OWN1', to_channel: 'fuel', to_truck: 'T555', amount_minor: 100000, created_by: 'acc' });
db.prepare('INSERT INTO fuel_limits(truck,period,amount_limit,created_at) VALUES(?,?,?,?)').run('T555', 'شهري', 1200, T);
W.postFuelFill({ truck_code: 'T555', owner_code: 'OWN1', amount_minor: 80000, code: 'FF-Z1', created_by: 'it' });
throws(() => W.postFuelFill({ truck_code: 'T555', owner_code: 'OWN1', amount_minor: 60000, code: 'FF-Z2', created_by: 'it' }), 'LIMIT_MONTHLY', 'WALLET-TRUCK: الحد الشهري (٨٠٠ مستخدم + ٦٠٠ من ١٢٠٠)');

// ===================== WALLET-PAY-SERVICES (٢٥٢١) =====================
throws(() => W.createOrder({ kind: 'payment', party_type: 'owner', party_code: 'OWN1', amount_minor: 1000 }), 'INVOICE_REF_REQUIRED', 'WALLET-PAY-SERVICES: سحب بدون مرجع فاتورة مرفوض');
const ord = W.createOrder({ kind: 'payment', party_type: 'owner', party_code: 'OWN1', amount_minor: 100000, invoice_ref: 'INV-501', beneficiary_type: 'vendor', beneficiary_id: 'V-9', ordered_by: 'OWN1' });
ok(ord.status === 'pending', 'WALLET-PAY-SERVICES: طلب سحب معلّق بأمر المالك ومرجع فاتورة');
const dec = W.decideOrder({ order_no: ord.order_no, approve: true, by: 'finance', counter_gl: '1110' });
ok(dec.status === 'posted' && money(dec.balance_minor) === 4500, 'WALLET-PAY-SERVICES: اعتماد ⇒ الحركة اتعملت والرصيد ٤٥٠٠');
const pmv = db.prepare('SELECT * FROM wallet_movements WHERE id=?').get(dec.movement_id);
ok(pmv.invoice_ref === 'INV-501' && pmv.ordered_by === 'OWN1' && pmv.approved_by === 'finance', 'WALLET-PAY-SERVICES: الحركة شايلة أمر المالك ومرجع الفاتورة والاعتماد');
throws(() => W.createOrder({ kind: 'payment', party_type: 'owner', party_code: 'OWN1', amount_minor: 99999999, invoice_ref: 'INV-9' }), 'INSUFFICIENT_FUNDS', 'WALLET-PAY-SERVICES: طلب أكبر من الرصيد مرفوض');

// ===================== WALLET-SINGLE-LEDGER (٢٥٢٢) =====================
const cli = W.partyAccount('client', 'CLI9', 'main', null, 'EGP');
W.topup({ party_type: 'client', party_code: 'CLI9', amount_minor: 100000, method_code: 'BANK', created_by: 'acc' });
W.postFuelTopup({ amount_minor: 200000, code: 'FT-9', method_code: 'CASH', created_by: 'acc' });
const tbl = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%movement%'").all().map((r) => r.name);
ok(tbl.length === 1, 'WALLET-SINGLE-LEDGER: جدول حركات واحد بس');
const srcs = new Set(db.prepare('SELECT DISTINCT source_type FROM wallet_movements').all().map((r) => r.source_type));
console.log('       [debug] source_types = ' + [...srcs].join(','));
ok(srcs.has('topup_request') && srcs.has('fuel_topup') && srcs.has('transfer'), 'WALLET-SINGLE-LEDGER: العميل والوقود والتحويلات في نفس الجدول');

// ===================== WALLET-INVARIANTS (٢٥٢٣) =====================
throws(() => W.post({ debit: cli, credit: W.companyAccount('1110', 'EGP'), amount_minor: 99999999, created_by: 'x' }), 'INSUFFICIENT_FUNDS', 'WALLET-INVARIANTS: مفيش رصيد سالب');
const ent = db.prepare("SELECT id FROM gl_entries WHERE source='wallet' LIMIT 1").get();
const lines = db.prepare('SELECT * FROM gl_lines WHERE entry_id=?').all(ent.id);
ok(lines.length === 2 && lines[0].debit === lines[1].credit, 'WALLET-INVARIANTS: قيد مزدوج — طرفين متساويين');
const before = W.balance(cli);
db.prepare('UPDATE wallet_accounts SET balance_cached=0 WHERE id=?').run(cli.id);
W.post({ debit: cli, credit: W.companyAccount('1110', 'EGP'), amount_minor: 1000, created_by: 'x' });
ok(W.balance(cli) === before - 1000, 'WALLET-INVARIANTS: الرصيد بيتحسب من الحركات (العمود الكاش ما بيفرقش)');
ok(db.prepare("SELECT COUNT(*) c FROM gl_lines WHERE account_code LIKE '3%'").get().c === 0, 'WALLET-INVARIANTS: مفيش إيراد من حركة محفظة');
ok(W.verify().ok, 'WALLET-INVARIANTS: verify() كل الفحوص خضر');

console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'OK ' + pass + '/' + pass));
process.exit(fail ? 1 : 0);
