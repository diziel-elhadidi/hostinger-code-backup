'use strict';
// اختبار التحصيل (collect.js): UJ-RP-3 نسبة التحصيل · UJ-OPS-12 قائمة التحصيلات · UJ-PAY-01-3 إيقاف الخدمة
//   node test/collect.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, op_code TEXT, party_code TEXT, party_name TEXT, issue_date TEXT, due_date TEXT, currency TEXT, total REAL, status TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, at TEXT, amount REAL, currency TEXT, voided_at TEXT);
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, offer TEXT, truck TEXT, driver TEXT, delivery_date TEXT, start_date TEXT, qty_plan REAL, c_rate REAL, c_cur TEXT, status TEXT, settled TEXT, cancel_reason TEXT, cancel_fee REAL, cancel_fee_basis TEXT, cancel_fee_state TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, from_place TEXT, to_place TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE employees (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT);
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, type TEXT, net REAL, currency TEXT, void TEXT, review TEXT, offer TEXT);
CREATE TABLE trucks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, type TEXT, tons REAL, ops_emp TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, u TEXT, act TEXT, e TEXT, c TEXT, d TEXT, at TEXT);
`);
const inv = db.prepare('INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,total,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)');
// ٢٨ ديسمبر ٢٠٢٦: التيست كان مربوط بتواريخ ثابتة (due ٢٠٢٦-١٢-٢٥) — أول ما التاريخ الحقيقي عدّاها
// بقت INV-2 متأخرة والمتأخر طلع ١١٠٠٠ بدل ٨٠٠٠. التواريخ بقت محسوبة من «النهاردة» فالتيست مايعتقشش.
// ٢٩ ديسمبر ٢٠٢٦: التيست بيقيس شهر «٢٠٢٦-١٢» بالنص، فالتواريخ لازم تكون مطلقة على نفس الشهر.
// كان فيه خليط: النقلات بتواريخ مطلقة (٢٠٢٦-١٢-٠٨) والفواتير بتواريخ نسبية للنهاردة — فلما النهاردة بقى ٢٩/١٢
// «فاتورة الشهر اللي فات» (‎-٢٨ يوم) وقعت جوه ديسمبر، فدخلت في المفوتر والتحصيل والمتبقي و١٢ فحص وقعوا.
const _past13 = '2026-12-13', _past28 = '2026-11-24', _future5 = '2026-12-31';
inv.run('INV-1', 'OP-1', 'C-1', 'شركة أ', '2026-12-09', _past13, 'جنيه', 10000, 'صادرة');
inv.run('INV-2', 'OP-2', 'C-2', 'شركة ب', '2026-12-11', _future5, 'جنيه', 5000, 'صادرة');
inv.run('INV-3', 'OP-3', 'C-1', 'شركة أ', _past28, _past28, 'جنيه', 4000, 'صادرة');
inv.run('INV-4', 'OP-4', 'C-3', 'شركة ج', '2026-12-06', '2026-12-30', 'جنيه', 2000, 'مسودة');
const pay = db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,currency,voided_at) VALUES(?,?,?,?,?)');
pay.run('INV-1', '2026-12-10T10:00:00Z', 6000, 'جنيه', null);
pay.run('INV-2', '2026-12-12T10:00:00Z', 2000, 'جنيه', null);
pay.run('INV-1', '2026-12-13T10:00:00Z', 1000, 'جنيه', '2026-12-14');   // ملغاة: متتحسبش
// 2026-12-21: operations بالشكل الحقيقي — مفيش client/client_name/c_amt/kinv؛ العميل على offers وموظف الأوبريشن على trucks
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('C-1', 'شركة أ');
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('C-2', 'شركة ب');
db.prepare('INSERT INTO employees(code,name) VALUES(?,?)').run('E-1', 'محمود');
db.prepare('INSERT INTO employees(code,name) VALUES(?,?)').run('E-2', 'سيد');
db.prepare('INSERT INTO offers(code,client,from_place,to_place) VALUES(?,?,?,?)').run('OF-1', 'C-1', 'القاهرة', 'الإسكندرية');
db.prepare('INSERT INTO offers(code,client,from_place,to_place) VALUES(?,?,?,?)').run('OF-2', 'C-2', 'الجيزة', 'أسيوط');
db.prepare('INSERT INTO offers(code,client,from_place,to_place) VALUES(?,?,?,?)').run('OF-3', 'C-1', 'طنطا', 'المنصورة');
const op = db.prepare('INSERT INTO operations(code,offer,truck,delivery_date,start_date,qty_plan,c_rate,c_cur,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)');
op.run('OP-1', 'OF-1', 'T-1', '2026-12-03', '2026-12-01', 1, 10000, 'جنيه', 'تم التسليم');
op.run('OP-2', 'OF-2', 'T-2', '2026-12-06', '2026-12-04', 1, 5000, 'جنيه', 'تم التسليم');
op.run('OP-3', 'OF-3', 'T-1', '2026-12-08', '2026-12-07', 1, 3000, 'جنيه', 'مقفلة مالياً');
const led = db.prepare('INSERT INTO ledger(operation,type,net,currency,void,review,offer) VALUES(?,?,?,?,?,?,?)');
led.run('OP-1', 'تحصيل من عميل', 6000, 'جنيه', '', 'معتمد', 'OF-1');
led.run('OP-2', 'تحصيل من عميل', 2000, 'جنيه', '', 'معتمد', 'OF-2');
led.run('OP-3', 'تحصيل من عميل', 500, 'جنيه', 'نعم', 'معتمد', 'OF-3');   // ملغي: متحسبش
const tr = db.prepare('INSERT INTO trucks(code,status,type,tons,is_test) VALUES(?,?,?,?,0)');
tr.run('T-1', 'متاحة', 'قلاب', 40); tr.run('T-2', 'خارج الخدمة', 'قلاب', 40); tr.run('T-3', 'متاحة', 'فرش', 30);

const settings = { collect: { service_stop_mode: 'block', service_stop_days: 10, service_stop_min_amount: 0, rate_window_months: 3 } };
const audited = [];
const inj = { db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '', audit: (u, a, e, c, d) => audited.push({ u, a, e, c, d }) };
// audit: الموديول بينادي require('./db').audit — في الاختبار بنمرر بديل
const C = require('../collect').setDb(inj);
C.ensure();

// RP-3
const r = C.rate('2026-12');
eq(r.invoiced, 15000, 'المفوتر في الشهر (بدون المسودة)');
eq(r.collected, 8000, 'المحصّل في الشهر (بدون الدفعة الملغاة)');
eq(r.rate, 53.3, 'UJ-RP-3 نسبة التحصيل = ٨٠٠٠ ÷ ١٥٠٠٠');
eq(r.clients.length, 2, 'عملاء في التقرير');
const c1 = r.clients.find((x) => x.party === 'C-1');
eq(c1.invoiced, 10000, 'مفوتر العميل الأول');
eq(c1.collected, 6000, 'محصّل العميل الأول');
eq(c1.rate, 60, 'نسبة تحصيل العميل الأول');
eq(c1.outstanding, 4000, 'متبقي على العميل الأول');
eq(r.trend.length, 3, 'اتجاه ٣ شهور من الإعدادات');

// OPS-12
const o = C.ops('2026-12');
eq(o.totals.count, 3, 'عدد النقلات المنفّذة');
eq(o.totals.due, 18000, 'إجمالي المستحق');
eq(o.totals.collected, 8000, 'إجمالي المحصّل');
eq(o.totals.left, 10000, 'إجمالي المتبقي');
eq(o.totals.no_due, 1, 'نقلة واحدة بلا فاتورة (بلا ميعاد صرف)');
same(o.rows[0].code, 'OP-1', 'الترتيب بالمتبقي تنازليًا');
const op3 = o.rows.find((x) => x.code === 'OP-3');
eq(op3.collected, 0, 'التحصيل الملغي مش بيتحسب');
eq(op3.left, 3000, 'متبقي النقلة الثالثة');
ok(op3.no_due === true, 'النقلة بلا فاتورة = بلا ميعاد صرف');
eq(C.ops('2026-12', true).rows.length, 1, 'فلتر «بلا ميعاد صرف»');

// PAY-01-3
const st = C.status();
eq(st.clients.length, 2, 'عملاء عليهم مستحق');
eq(st.totals.outstanding, 11000, 'إجمالي المستحق (١٠٠٠٠−٦٠٠٠ + ٥٠٠٠−٢٠٠٠ + ٤٠٠٠−٠)');
eq(st.totals.overdue, 8000, 'المتأخر: فواتير عدّى استحقاقها (٤٠٠٠ + ٤٠٠٠)');
const a1 = st.clients.find((x) => x.party === 'C-1');
ok(a1.suspended === true, 'العميل الأول موقوف (متأخر ٩٠٠٠ من ٢٠ يوم)', JSON.stringify({ od: a1.overdue, days: a1.oldest_days }));
const b1 = st.clients.find((x) => x.party === 'C-2');
ok(b1.suspended === false, 'العميل التاني مش موقوف (لسه في الميعاد)');
// الحارس
let err = null; try { C.guard('C-1', { username: 'ops1', role: 'operations' }, {}); } catch (e) { err = e; }
ok(err && err.code === 'SERVICE_STOP', 'block: إنشاء شغل لعميل موقوف مرفوض', err && err.message);
const g2 = C.guard('C-2', { username: 'ops1', role: 'operations' }, {});
ok(g2.ok === true, 'عميل مش موقوف يعدي');
// استثناء مالي
let over = null; try { over = C.guard('C-1', { username: 'ops1', role: 'operations' }, { service_stop_override: 'شغل متعاقد عليه' }); } catch (e) { over = { error: e.code || e.message }; }
ok(over && over.error === 'SERVICE_STOP', 'سبب مكتوب من غير دور مالي مايفكش المنع', JSON.stringify(over).slice(0, 80));
// warn mode
settings.collect.service_stop_mode = 'warn';
const g3 = C.guard('C-1', { username: 'ops1', role: 'operations' }, {});
ok(g3.ok === true && g3.warn === true, 'warn: بيعدي ويسجل تحذير');
settings.collect.service_stop_mode = 'off';
ok(C.guard('C-1', {}, {}).why === 'OFF', 'off: مفيش فحص');
settings.collect.service_stop_mode = 'block';

// الإعدادات
const sv = C.saveSettings({ service_stop_days: 45, service_stop_mode: 'block' }, { username: 'admin' });
eq(sv.settings.service_stop_days, 45, 'حفظ أيام الإيقاف');
eq(C.cfg().service_stop_days, 45, 'القراءة من الإعدادات');
settings.collect.service_stop_days = 10;
const sum = C.summary('2026-12');
eq(sum.rate, 53.3, 'الملخص: نسبة التحصيل');
eq(sum.clients.suspended, 1, 'الملخص: عملاء موقوفين');

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK collect all checks');
process.exit(fails ? 1 : 0);
