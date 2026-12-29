'use strict';
// MULTI-CURRENCY-FX-SNAPSHOT — قرار محمد ٢٩ ديسمبر ٢٠٢٦ (تليجرام 296693277):
//   «الجنيه عملة الأساس، وكل عرض ونقلة وفاتورة يبقى ليه عملته وسعر صرف محفوظ يوم العملية،
//    والتقارير تتحول للجنيه تلقائي».
// الفحوص:
//   (١) السعر بيتحفظ على المستند وقت العملية (عرض/نقلة/فاتورة/دفتر).
//   (٢) السعر المحفوظ ما بيتغيّرش لما سعر تاني يتسجل بعد كده — ولا وقت العرض.
//   (٣) عملة ملهاش سعر: المستند بيتحفظ بس السعر NULL وحالته «غير مغطى» — ممنوع جمعها بسعر ١.
//   (٤) تغيير عملة المستند بيعمل سناب شوت جديد للسعر (مش يفضل سعر العملة القديمة).
//   (٥) مركز العملات (التقارير) بيحوّل بالسعر المحفوظ على الصف، مش بسعر النهارده.
//   node test/fxsnap.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fxsnap-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE fx_rates (id INTEGER PRIMARY KEY AUTOINCREMENT, currency TEXT, rate_date TEXT, rate_to_egp REAL, is_test INTEGER DEFAULT 0, note TEXT);
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, type TEXT, party TEXT, net REAL, currency TEXT, void TEXT, review TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, currency TEXT, s_currency TEXT, price REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, start_date TEXT, created_at TEXT, c_cur TEXT, s_cur TEXT, c_rate REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, issue_date TEXT, currency TEXT, total REAL, is_test INTEGER DEFAULT 0);
`);

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', { db, getSettings: () => ({ lists: { currencies: ['EGP', 'USD', 'EUR', 'SAR', 'AED'] } }), setSetting: () => {}, noTest: () => '', audit: () => {}, now: () => '2026-12-29T08:00:00Z' });
const FX = require('../fxsnap');

// (٠) الأعمدة بتتضاف على أي قاعدة موجودة
const e0 = FX.ensure();
ok(e0.added.length >= 10, 'FX-SNAP: ensure() ضاف أعمدة السعر على الجداول الأربعة', JSON.stringify(e0.added));
ok(FX.cols('invoices').has('fx_rate') && FX.cols('operations').has('c_fx_rate') && FX.cols('offers').has('s_fx_rate_date'), 'FX-SNAP: الأعمدة الثلاثة (rate / rate_date / cur) موجودة على كل جدول');

// سعر الدولار مسجل بتاريخ ٢٥ ديسمبر = ٥٠، وسعر أحدث ٢٩ ديسمبر = ٥٢
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('USD', '2026-12-25', 50);
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('USD', '2026-12-29', 52);
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('EUR', '2026-12-20', 55);

// (١) العرض: دولار بتاريخ ٢٦ ديسمبر → السعر الساري في تاريخ المستند = ٥٠ (مش ٥٢)
db.prepare('INSERT INTO offers(code,date,currency,price,is_test) VALUES(?,?,?,?,0)').run('ORD-2026-000001', '2026-12-26', 'USD', 1000);
let o = FX.stamp('offers', 'ORD-2026-000001');
eq(o.fx.rate, 50, 'FX-SNAP: عرض بالدولار أخد سعر تاريخ المستند (٥٠) مش سعر النهارده (٥٢)');
same(o.fx.rate_date, '2026-12-25', 'FX-SNAP: تاريخ السعر المحفوظ على العرض = آخر سعر ≤ تاريخ المستند');
same(db.prepare('SELECT fx_cur FROM offers WHERE code=?').get('ORD-2026-000001').fx_cur, 'USD', 'FX-SNAP: العملة اللي السعر تابع لها محفوظة مع السعر');

// (٢) السعر المحفوظ ما بيتغيّرش لما سعر جديد يتسجل
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('USD', '2026-12-30', 60);
const o2 = FX.stamp('offers', 'ORD-2026-000001');
same(o2.fx.status, 'kept', 'FX-SNAP: إعادة الختم ما بتلمسش سعر محفوظ لنفس العملة');
eq(db.prepare('SELECT fx_rate FROM offers WHERE code=?').get('ORD-2026-000001').fx_rate, 50, 'FX-SNAP: سعر العرض فضل ٥٠ بعد تسجيل سعر ٦٠');

// (٣) عملة ملهاش سعر خالص
db.prepare('INSERT INTO offers(code,date,currency,price,is_test) VALUES(?,?,?,?,0)').run('ORD-2026-000002', '2026-12-26', 'AED', 800);
const o3 = FX.stamp('offers', 'ORD-2026-000002');
same(o3.fx.status, 'missing', 'FX-SNAP: عرض بالدرهم من غير سعر → الحالة «غير مغطى»');
ok(db.prepare('SELECT fx_rate FROM offers WHERE code=?').get('ORD-2026-000002').fx_rate === null, 'FX-SNAP: السعر NULL — مش صفر ومش ١');

// (٤) تغيير العملة على المستند = سناب شوت جديد
db.prepare('UPDATE offers SET currency=?, fx_rate=NULL, fx_rate_date=NULL WHERE code=?').run('EUR', 'ORD-2026-000001');
const o4 = FX.stamp('offers', 'ORD-2026-000001');
eq(o4.fx.rate, 55, 'FX-SNAP: بعد تغيير العملة لليورو السعر اتعاد من أول وجديد (٥٥)');
same(o4.fx.currency, 'EUR', 'FX-SNAP: العملة المرتبطة بالسعر اتحدثت');

// الجنيه = ١ دايماً ومن غير صف في fx_rates
db.prepare('INSERT INTO operations(code,start_date,c_cur,c_rate,is_test) VALUES(?,?,?,?,0)').run('OP-2026-001', '2026-12-26', 'جنيه', 500);
const op = FX.stamp('operations', 'OP-2026-001');
eq(op.c_fx.rate, 1, 'FX-SNAP: النقلة بالجنيه سعرها ١');
same(op.c_fx.status, 'base', 'FX-SNAP: النقلة بالجنيه حالتها base');

// النقلة بالدولار
db.prepare('INSERT INTO operations(code,start_date,c_cur,c_rate,is_test) VALUES(?,?,?,?,0)').run('OP-2026-002', '2026-12-27', 'USD', 300);
const op2 = FX.stamp('operations', 'OP-2026-002');
eq(op2.c_fx.rate, 50, 'FX-SNAP: النقلة بالدولار أخدت سعر ٢٧ ديسمبر (٥٠)');
same(op2.c_fx.rate_date, '2026-12-25', 'FX-SNAP: تاريخ السعر على النقلة محفوظ');

// الفاتورة (المفتاح invoice_no)
db.prepare('INSERT INTO invoices(invoice_no,issue_date,currency,total,is_test) VALUES(?,?,?,?,0)').run('INV-2026-0007', '2026-12-29', 'USD', 2000);
const inv = FX.stampInvoice('INV-2026-0007');
eq(inv.fx.rate, 52, 'FX-SNAP: الفاتورة أخدت سعر تاريخ إصدارها (٥٢)');

// (٥) مركز العملات بيحوّل بالسعر المحفوظ على الصف
stub('../db', { db, getSettings: () => ({ lists: { currencies: ['EGP', 'USD', 'EUR', 'SAR', 'AED'] } }), setSetting: () => {}, noTest: () => '', audit: () => {}, now: () => '2026-12-29T08:00:00Z' });
const FXC = require('../fxcenter');
FXC.ensure();
const insL = db.prepare('INSERT INTO ledger(code,date,type,party,net,currency,void,review,is_test) VALUES(?,?,?,?,?,?,?,?,0)');
// صف بسعر محفوظ ٥٠ في ٢٠ ديسمبر، وسعر السوق في ٢٩ ديسمبر ٦٠ → لازم يتحوّل بـ٥٠
insL.run('L1', '2026-12-20', 'تحصيل من عميل', 'C-1', 100, 'USD', '', 'معتمد');
db.prepare('UPDATE ledger SET fx_rate=?, fx_rate_date=?, fx_cur=? WHERE code=?').run(50, '2026-12-18', 'USD', 'L1');
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('USD', '2026-12-20', 60);
// صف من غير سعر محفوظ وليه سعر سوق → يتحوّل بسعر السوق (السلوك القديم لسه شغال)
insL.run('L2', '2026-12-21', 'تحصيل من عميل', 'C-2', 10, 'USD', '', 'معتمد');
const out = FXC.build({ url: '/api/fin/currency?test=0' }, 0);
const usd = out.centers.find((c) => c.currency_code === 'USD');
eq(usd.total_egp, 5600, 'FX-SNAP: التقارير حوّلت ١٠٠×٥٠ (محفوظ) + ١٠×٦٠ (سوق) = ٥٦٠٠');
const d1 = out.details.rows.find((r) => r.code === 'L1') || {};
eq(d1.rate_used, 50, 'FX-SNAP: صف الدفتر اتقرأ بسعره المحفوظ (٥٠) مش سعر السوق (٦٠)');
same(d1.fx_status, 'محفوظ', 'FX-SNAP: حالة الصف بتقول إن السعر محفوظ');

// الناقص بيتعلن
db.prepare('INSERT INTO fx_rates(currency,rate_date,rate_to_egp,is_test) VALUES(?,?,?,0)').run('AED', '2026-12-01', 13.6);
insL.run('L3', '2026-12-22', 'تحصيل من عميل', 'C-3', 5, 'SAR', '', 'معتمد');
const out2 = FXC.build({ url: '/api/fin/currency?test=0' }, 0);
const sar = out2.centers.find((c) => c.currency_code === 'SAR');
same(sar.fx_status, 'ناقص', 'FX-SNAP: عملة من غير سعر بتبقى «ناقص» ومش داخلة في الرقم الموحّد');
ok(sar.included_in_unified === false, 'FX-SNAP: العملة الناقصة مش بتتجمّع بسعر ١');

// قايمة العملات من الإعدادات
const miss = FX.missing({ is_test: false });
ok(miss.some((r) => r.doc === 'ORD-2026-000002' && r.currency === 'AED'), 'FX-SNAP: تقرير النواقص بيلقط العرض بالدرهم من غير سعر', JSON.stringify(miss));

console.log(fails ? `\n${fails} فشل` : '\nMULTI-CURRENCY-FX-SNAPSHOT: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
