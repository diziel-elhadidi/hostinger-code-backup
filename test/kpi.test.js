'use strict';
// ============================================================================
// اختبار محرك المؤشرات (kpi.js) — من غير سيرفر ومن غير قاعدة النظام.
//   node test/kpi.test.js
// بيبني قاعدة SQLite مؤقتة بنفس أعمدة الجداول اللي المحرك بيقراها، ويقارن الأرقام بحساب يدوي.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.011, label, `متوقع ${want} · طلع ${got}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kpi-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, start_date TEXT, delivery_date TEXT, on_time TEXT,
  truck TEXT, client TEXT, client_name TEXT, sales_emp_name TEXT, from_place TEXT, to_place TEXT, c_amt REAL, s_payable REAL, margin REAL,
  weight_diff REAL, qty REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE trucks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, tons REAL, base_place TEXT, work_areas TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE shortages (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, operation TEXT, status TEXT, c_amount REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, title TEXT, status TEXT, assignee TEXT, assignee_name TEXT, due TEXT, done_at TEXT);
`);
const ins = db.prepare('INSERT INTO operations(code,status,start_date,delivery_date,on_time,truck,client,client_name,sales_emp_name,from_place,to_place,c_amt,s_payable,weight_diff,qty,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
ins.run('OP-1', 'تم التسليم', '2026-12-01', '2026-12-02', 'نعم', 'T-1', 'C-1', 'شركة أ', 'أحمد', 'القاهرة', 'الإسكندرية', 10000, 8000, 0, 20, 0);
ins.run('OP-2', 'مقفلة مالياً', '2026-12-03', '2026-12-05', 'لا', 'T-1', 'C-2', 'شركة ب', 'أحمد', 'القاهرة', 'أسيوط', 5000, 5000, 100, 30, 0);
ins.run('OP-3', 'تم التسليم', '2026-12-10', '2026-12-10', '', 'T-2', 'C-1', 'شركة أ', 'سارة', 'طنطا', 'المنصورة', 2000, 1000, 0, 10, 0);
ins.run('OP-4', 'جاري التنفيذ', '2026-12-15', '', '', 'T-2', 'C-1', 'شركة أ', 'سارة', 'القاهرة', 'أسوان', 0, 0, 0, 0, 0);
ins.run('OP-5', 'ملغاة', '2026-12-16', '2026-12-16', '', 'T-3', 'C-2', 'شركة ب', 'أحمد', 'القاهرة', 'قنا', 0, 0, 0, 0, 0);
const tr = db.prepare('INSERT INTO trucks(code,status,tons,base_place,work_areas,is_test) VALUES(?,?,?,?,?,0)');
tr.run('T-1', 'في عملية', 40, 'القاهرة', 'القاهرة');
tr.run('T-2', 'متاحة', 40, 'طنطا', 'الغربية');
tr.run('T-3', 'متاحة', 30, 'القاهرة', 'القاهرة');
const sh = db.prepare('INSERT INTO shortages(code,date,operation,status,c_amount,is_test) VALUES(?,?,?,?,?,0)');
sh.run('SH-1', '2026-12-02', 'OP-1', 'معتمد', 500);
sh.run('SH-2', '2026-12-10', 'OP-3', 'مرفوض', 900);
const tk = db.prepare('INSERT INTO tasks(code,title,status,assignee,assignee_name,due,done_at) VALUES(?,?,?,?,?,?,?)');
tk.run('TK-1', 'مهمة', 'مكتملة', 'E-1', 'أحمد', '2026-12-05', '2026-12-04');
tk.run('TK-2', 'مهمة', 'مكتملة', 'E-1', 'أحمد', '2026-12-08', '2026-12-10');
tk.run('TK-3', 'مهمة', 'قيد التنفيذ', 'E-2', 'سارة', '2026-12-01', '');

const settings = {};
const K = require('../kpi').setDb({
  db,
  getSettings: () => Object.assign({ kpi: K && K._t ? K._t : {} }, settings),
  setSetting: (k, v) => { settings[k] = v; },
  noTest: () => ''
});
K._t = { on_time_target: 90, deficit_target: 2, utilization_target: 75, delivered_statuses: ['تم التسليم', 'مقفلة مالياً'], available_truck_status: 'متاحة' };

const s = K.summary('2026-12');
eq(s.ops, 5, 'عدد النقلات في الشهر');
eq(s.delivered, 3, 'النقلات المنفّذة (بدون الملغاة)');
eq(s.open, 1, 'النقلات المفتوحة');
eq(s.cancelled, 1, 'النقلات الملغاة');
eq(s.revenue, 17000, 'الإيراد = مجموع مبالغ العميل');
eq(s.cost, 14000, 'التكلفة = مجموع مستحقات المورد');
eq(s.margin, 3000, 'الهامش');
eq(s.margin_pct, 17.6, 'نسبة الهامش');

eq(s.on_time.rated, 2, 'النقلات المسجلة «في الميعاد؟»');
eq(s.on_time.on_time, 1, 'اللي جت في الميعاد');
eq(s.on_time.unrated, 1, 'نقلة منفّذة من غير تحديد');
eq(s.on_time_pct, 50, 'RP-1 نسبة الالتزام (١ من ٢)');

eq(s.deficit.ops, 2, 'RP-2 نقلات عليها عجز (فرق وزن + بلاغ معتمد)');
eq(s.deficit.amount, 500, 'مبلغ العجز = البلاغ المعتمد بس (المرفوض مستبعد)');
eq(s.deficit_pct, 66.7, 'نسبة العجز من النقلات');
eq(s.deficit.pct_amount, 2.9, 'مبلغ العجز كنسبة من الإيراد');

eq(s.utilization.days, 31, 'أيام الشهر');
eq(s.utilization.used, 2, 'عربيات اشتغلت');
eq(s.utilization.idle, 1, 'عربية متاحة بلا شغل');
eq(s.utilization.pct, 11.3, 'RP-4 نسبة الاستخدام = ٧ يوم شغل / (٢ عربية × ٣١)');
const t1 = s.utilization.rows.find((r) => r.code === 'T-1');
eq(t1.busy_days, 5, 'T-1 مشغولة ٥ أيام (٢ + ٣)');
eq(t1.pct, 16.1, 'نسبة استخدام T-1');
const t3 = s.utilization.rows.find((r) => r.code === 'T-3');
ok(t3.idle === true, 'T-3 متاحة بلا نقلات = عاطلة');

const d = K.dashboard('2026-12');
eq(d.cards.length, 6, 'عدد كروت لوحة المؤشرات');
const ot = d.cards.find((c) => c.key === 'on_time');
eq(ot.value, 50, 'كارت الالتزام');
ok(ot.status === 'bad', 'حالة الكارت: أقل من ٨٠٪ من الهدف = أحمر', ot.status);
const df = d.cards.find((c) => c.key === 'deficit');
ok(df.status === 'bad', 'كارت العجز: ٦٦.٧٪ فوق ضعف الحد = أحمر', df.status);
ok(ot.delta === null, 'RP-6 الفرق عن الشهر السابق = لا يوجد بيانات للشهر السابق');
eq(d.series.length, 6, 'سلسلة ٦ شهور للشاشة');
ok(d.series[5].month === '2026-12', 'آخر نقطة في السلسلة = الشهر الحالي', d.series[5].month);

const b = K.salesBoard('2026-12');
eq(b.totals.ops, 3, 'SLS-6 إجمالي النقلات');
eq(b.totals.employees, 2, 'SLS-6 عدد موظفي المبيعات');
const ah = b.rows.find((r) => r.name === 'أحمد');
eq(ah.revenue, 15000, 'مبيعات أحمد');
eq(ah.clients, 2, 'عملاء أحمد');
eq(ah.avg_price, 7500, 'متوسط سعر النقلة لأحمد');
eq(ah.margin_pct, 13.3, 'هامش أحمد');
const sa = b.rows.find((r) => r.name === 'سارة');
eq(sa.revenue, 2000, 'مبيعات سارة');
eq(sa.share_pct, 11.8, 'نصيب سارة من الإيراد');

const pe = K.salesByEmployee('2026-12');
eq(pe.months.length, 3, 'SLS-9 ثلاث شهور للمقارنة');
eq(pe.rows.length, 2, 'SLS-9 صف لكل موظف');
const ahE = pe.rows.find((r) => r.name === 'أحمد');
eq(ahE.current.revenue, 15000, 'SLS-9 إيراد الشهر الحالي');
eq(ahE.previous.revenue, 0, 'SLS-9 الشهر السابق فاضي');
ok(ahE.top_client && ahE.top_client.name === 'شركة أ', 'SLS-9 أفضل عميل', JSON.stringify(ahE.top_client));

const tp = K.taskProductivity('2026-12');
eq(tp.totals.total, 3, 'PLN-11 إجمالي المهام');
eq(tp.totals.done, 2, 'PLN-11 المكتملة');
eq(tp.totals.on_time_pct, 50, 'PLN-11 الالتزام بموعد المهمة');
eq(tp.totals.overdue, 1, 'PLN-11 المتأخرة المفتوحة');
const ahT = tp.rows.find((r) => r.name === 'أحمد');
eq(ahT.avg_delay_days, 1, 'PLN-11 متوسط التأخير = يوم (٠+٢)/٢');
const saT = tp.rows.find((r) => r.name === 'سارة');
eq(saT.done_pct, 0, 'PLN-11 نسبة إنجاز سارة');

const inl = K.inline('parties', ['C-1'], '2026-12');
eq(inl.rows['C-1'].ops, 2, 'RP-7 نقلات العميل على شاشته');
eq(inl.rows['C-1'].on_time_pct, 100, 'RP-7 نسبة التزام العميل');
const inT = K.inline('trucks', ['T-1'], '2026-12');
eq(inT.rows['T-1'].pct, 16.1, 'RP-7 نسبة استخدام العربية على شاشتها');

const rp = K.report('2026-12');
eq(rp.clients.length, 2, 'RP-9 أعلى العملاء');
ok(rp.clients[0].key === 'شركة أ', 'RP-9 ترتيب العملاء بالإيراد', rp.clients[0].key);
eq(rp.clients[0].revenue, 12000, 'RP-9 إيراد أكبر عميل');
eq(rp.routes.length, 3, 'RP-9 الخطوط');
ok(rp.alerts.length >= 3, 'RP-9 تنبيهات التقرير', rp.alerts.length);
eq(rp.volume.revenue, 17000, 'RP-9 قسم الحجم');

const st = K.saveTargets({ on_time_target: 85, deficit_target: 3 }, { username: 'admin' });
eq(st.targets.on_time_target, 85, 'حفظ هدف الالتزام');
eq(st.targets.deficit_target, 3, 'حفظ حد العجز');
eq(K.cfg().on_time_target, 85, 'القراءة من الإعدادات بعد الحفظ');
eq(K.cfg().ticket_sla_hours, 48, 'الافتراضي الباقي مش اتغيّر');

// مصدر واحد: لو kpis.js (بند ٣٥٤) متاح، الأرقام بتيجي منه بدل حساب تاني
K.setDb({ db, getSettings: () => Object.assign({ kpi: {} }, settings), setSetting: (k, v) => { settings[k] = v; }, noTest: () => '',
  kpis: () => ({ kpis: [{ key: 'on_time_pct', value: 77.7, unit: '%', label: 'التسليم في الميعاد' }, { key: 'dso_days', value: 12, unit: 'يوم', label: 'متوسط التحصيل' }, { key: 'overdue', value: 5000, unit: 'جنيه', label: 'أرصدة متأخرة' }] }) });
const d2 = K.dashboard('2026-12');
eq(d2.cards.find((c) => c.key === 'on_time').value, 77.7, 'التسليم في الميعاد بياخد رقم kpis.js (مصدر واحد)');
ok(d2.cards.some((c) => c.key === 'dso_days'), 'كارت متوسط التحصيل بيظهر من kpis.js');
ok(d2.cards.some((c) => c.key === 'overdue'), 'كارت الأرصدة المتأخرة بيظهر من kpis.js');
eq(d2.current.legacy.dso_days.value, 12, 'القيم المحفوظة من kpis.js في الملخص');

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK kpi ' + 'all checks');
process.exit(fails ? 1 : 0);
