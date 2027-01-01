'use strict';
// ============================================================================
// اختبار حساب التوقعات النقدية — من غير أي اتصال بالسيرفر
//   node test/cashproj.test.js
// بيعمل قاعدة SQLite مؤقتة، بيحط بيانات ثابتة (عملاء/موردين/مصروفات/بنود يدوية)،
// ويتأكد من الأرقام المتوقعة بالحساب اليدوي. يرجع بكود 1 إن كان هناك أي فرق.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const CP = require('../cashproj');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.011, label, `متوقع ${want} · طلع ${got}`);
const same = (got, want, label) => ok(String(got) === String(want), label, `متوقع ${want} · طلع ${got}`);

// ---------- قاعدة مؤقتة ----------
const dir = require('./_drill').mk('cashproj-');
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, category TEXT, amount REAL, status TEXT, is_test INTEGER DEFAULT 0)`);
const exp = db.prepare('INSERT INTO expenses(code,date,category,amount,status,is_test) VALUES(?,?,?,?,?,?)');
exp.run('EX-1', '2026-09-05', 'إيجار مكتب', 3000, 'معتمد', 0);
exp.run('EX-2', '2026-10-05', 'إيجار مكتب', 3000, 'معتمد', 0);
exp.run('EX-3', '2026-11-05', 'إيجار مكتب', 3000, 'معتمد', 0);
exp.run('EX-4', '2026-11-09', 'كهرباء', 600, 'معتمد', 0);
exp.run('EX-5', '2026-11-10', 'صيانة', 9000, 'مرفوض', 0);          // مرفوض: غير داخل
exp.run('EX-6', '2026-11-11', 'بند تجريبي', 5000, 'معتمد', 1);      // موسوم تجريبي: مستثنى افتراضيًا

const audits = [];
const D = {
  db,
  getSettings: () => D._s || {},
  setSetting: (k, v) => { D._s = Object.assign({}, D._s, { [k]: v }); },
  audit: (u, a, e, c, d) => audits.push({ u, a, e, c, d }),
};

// ---------- بيانات كشوف الحساب (بديل compute.statement) ----------
const TODAY = '2026-12-07';
// عملة الأساس من الكود نفسه (EGP) لا حرفيًا: الاختبار يجب أن يمشي مع ما يستخدمه السيرفر
const BASEC = require('../meta').BASE_CUR || 'جنيه';
const ST = {
  'CD-001': [
    { code: 'OP-1', date: '2026-11-20', invoice: 10000, payment: null, due: '2026-12-20' },
    { code: 'LD-1', date: '2026-12-01', invoice: null, payment: 4000, due: null },
  ],
  'CD-002': [
    { code: 'OP-2', date: '2026-10-10', invoice: 3000, payment: null, due: '2026-11-10' },   // متأخرة
    { code: 'OP-3', date: '2026-12-15', invoice: 5000, payment: null, due: '2027-01-15' },
    { code: 'LD-2', date: '2026-12-02', invoice: null, payment: 1000, due: null },           // بتتقاصّ على الأقدم
  ],
  'CD-003': [
    { code: 'OP-4', date: '2026-12-01', invoice: 2000, payment: null, due: '2027-06-01' },
  ],
  'CD-004': [
    { code: 'OP-5', date: '2026-12-01', invoice: 9000, payment: null, due: '2028-03-01' },   // بعد الخطة
  ],
  'SP-001': [
    { code: 'OP-6', date: '2026-11-25', invoice: 4000, payment: null, due: '2026-12-10' },
    { code: 'LD-3', date: '2026-12-03', invoice: null, payment: 1000, due: null },
  ],
  'SP-002': [
    { code: 'OP-7', date: '2026-12-02', invoice: 6000, payment: null, due: '2027-02-01' },
  ],
};
const PARTIES = [
  { code: 'CD-001', type: 'عميل مباشر' }, { code: 'CD-002', type: 'عميل مباشر' },
  { code: 'CD-003', type: 'عميل باطن' }, { code: 'CD-004', type: 'عميل مباشر' },
  { code: 'SP-001', type: 'مورد' }, { code: 'SP-002', type: 'مورد' },
  { code: 'OW-001', type: 'مالك فرد' },   // من غير كشف: ما يظهرش
];
const N = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v)) ? 0 : +v;
const r2 = (n) => Math.round((+n || 0) * 100) / 100;
const K = {
  BASE: BASEC, todayISO: () => TODAY, N, round2: r2,
  computeAll: () => ({ R: { parties: PARTIES }, today: TODAY }),
  statement: (code, cur) => { const lines = ST[code]; return lines && cur === BASEC ? { currency: BASEC, lines } : null; },
};
const cashbook = () => ({ closing: 100000 });

// ---------- ١) مستحقات: فاتورة ناقص دفعات، والدفعة على الأقدم ----------
console.log('\n== ١) قراءة المستحقات ==');
const open2 = CP.openLines(K, 'CD-002', BASEC);
eq(open2.length, 2, 'عميل عليه فاتورتين: باقي ٢ سطور');
eq(open2[0].amount, 2000, 'الدفعة ١٠٠٠ اتخصمت من أقدم فاتورة (٣٠٠٠ → ٢٠٠٠)');
eq(open2[1].amount, 5000, 'الفاتورة التانية زي ما هي');
eq(CP.openLines(K, 'CD-001', BASEC)[0].amount, 6000, 'فاتورة ١٠٠٠٠ ناقص دفعة ٤٠٠٠ = ٦٠٠٠');
eq(CP.openLines(K, 'OW-001', BASEC).length, 0, 'طرف من غير كشف ما بيدخلش');

// ---------- ٢) المصروفات المتكررة ----------
console.log('\n== ٢) متوسط المصروفات المتكررة ==');
const bl = CP.baseline(D, K, { window: 6, include_test: false });
eq(bl.monthly, 2400, 'المتوسط الشهري = ٢٤٠٠ (إيجار ٩٠٠٠÷٤ + كهرباء ٦٠٠÷٤)');
eq(bl.months_div, 4, 'القسمة على ٤ شهور (من أول مصروف معتمد)');
ok(!bl.lines.some((l) => l.label === 'صيانة'), 'المصروف المرفوض غير داخل');
ok(!bl.lines.some((l) => l.label === 'بند تجريبي'), 'الموسوم «تجريبي» مستثنى افتراضيًا');
const blT = CP.baseline(D, K, { window: 6, include_test: true });
ok(blT.monthly > bl.monthly, 'لو سمحنا بالتجريبي المتوسط بيزيد');

// ---------- ٣) البنود اليدوية ----------
console.log('\n== ٣) إدخال بنود يدوية ==');
const add = (b) => CP.saveItem(D, b, 'acc-1');
const i1 = add({ kind: 'income', bucket: 'operating', title: 'عقد نقل شهري — شركة النور', amount: 12000, freq: 'monthly', start_month: '2026-12', end_month: '2027-11' });
const i2 = add({ kind: 'obligation', bucket: 'fixed', title: 'مرتبات', amount: 25000, freq: 'monthly', start_month: '2026-12' });
const i3 = add({ kind: 'obligation', bucket: 'fixed', title: 'تأمينات', amount: 4000, freq: 'quarterly', start_month: '2026-12' });
const i4 = add({ kind: 'obligation', bucket: 'fixed', title: 'اشتراك برنامج', amount: 1500, freq: 'once', start_month: '2027-03' });
const i5 = add({ kind: 'income', bucket: 'other', title: 'دفعة مقدمة', amount: 5000, freq: 'once', start_month: '2027-01' });
add({ kind: 'obligation', bucket: 'operating', title: 'بند موقوف', amount: 99999, freq: 'monthly', start_month: '2026-12', active: false });
add({ kind: 'income', bucket: 'other', title: 'بند بالدولار', amount: 500, cur: 'دولار', freq: 'monthly', start_month: '2026-12' });
ok(i1.id > 0 && i2.id > 0, 'البنود اتسجلت');
ok(audits.filter((a) => a.a === 'cash_plan_add').length === 7, 'كل إضافة اتسجلت في سجل التدقيق');
const bads = [
  [{ kind: 'x', title: 'a', amount: 1, freq: 'monthly', start_month: '2026-12' }, 'نوع غلط'],
  [{ kind: 'income', title: '', amount: 1, freq: 'monthly', start_month: '2026-12' }, 'من غير اسم'],
  [{ kind: 'income', title: 'a', amount: 0, freq: 'monthly', start_month: '2026-12' }, 'مبلغ صفر'],
  [{ kind: 'income', title: 'a', amount: 5, freq: 'weekly', start_month: '2026-12' }, 'تكرار غلط'],
  [{ kind: 'income', title: 'a', amount: 5, freq: 'monthly', start_month: '12-2026' }, 'شهر بصيغة غلط'],
  [{ kind: 'income', title: 'a', amount: 5, freq: 'monthly', start_month: '2026-12', end_month: '2026-10' }, 'نهاية قبل البداية'],
];
for (const [b, why] of bads) {
  let threw = false; try { CP.saveItem(D, b, 'acc-1'); } catch { threw = true; }
  ok(threw, 'اترفض: ' + why);
}
eq(CP.listItems(D).filter((x) => x.active).length, 6, 'البنود النشطة = ٦ (الموقوف غير نشط)');

// ---------- ٤) الخطة ----------
console.log('\n== ٤) الخطة ١٢ شهر ==');
const plan = CP.computePlan({ K, D, cashbook }, { months: 12 });
eq(plan.rows.length, 12, '١٢ شهر');
eq(plan.opening_cash, 100000, 'الرصيد الافتتاحي من الخزينة');
eq(plan.auto.recv_total, 24000, 'إجمالي مستحقات العملاء = ٢٤٠٠٠ (منهم ٩٠٠٠ بعد الخطة)');
eq(plan.auto.recv_beyond, 9000, 'المستحق بعد الـ١٢ شهر = ٩٠٠٠');
eq(plan.auto.recv_overdue, 2000, 'المتأخر = ٢٠٠٠ (داخل الشهر الحالي)');
eq(plan.auto.pay_total, 9000, 'إجمالي مستحقات الموردين = ٩٠٠٠');

const d = plan.rows[0];
same(d.month, '2026-12', 'أول شهر = الشهر الحالي');
eq(d.receivables, 8000, 'مستحقات الشهر: ٦٠٠٠ + ٢٠٠٠ متأخر');
eq(d.collect, 7200, 'التحصيل المتوقع ٩٠٪ = ٧٢٠٠');
eq(d.revenue, 19200, 'الإيراد المتوقع = ٧٢٠٠ + ١٢٠٠٠ عقد');
eq(d.payables, 3000, 'سداد موردين = ٣٠٠٠');
eq(d.baseline, 2400, 'المصروف المتكرر = ٢٤٠٠');
eq(d.manual_obligations, 29000, 'التزامات يدوية = مرتبات ٢٥٠٠٠ + تأمينات ٤٠٠٠');
eq(d.fixed, 31400, 'عمود المصروفات الثابتة = ٢٤٠٠ + ٢٥٠٠٠ + ٤٠٠٠');
eq(d.obligations, 34400, 'إجمالي الالتزامات = ٣٠٠٠ + ٢٩٠٠٠ + ٢٤٠٠');
eq(d.net, -15200, 'الصافي = ١٩٢٠٠ − ٣٤٤٠٠');
eq(d.balance, 84800, 'الرصيد التراكمي = ١٠٠٠٠٠ − ١٥٢٠٠');

const jan = plan.rows[1];
eq(jan.receivables, 5000, 'يناير: فاتورة ٥٠٠٠');
eq(jan.collect, 4500, 'يناير: تحصيل ٩٠٪');
eq(jan.manual_income, 17000, 'يناير: عقد ١٢٠٠٠ + دفعة مقدمة ٥٠٠٠');
eq(jan.revenue, 21500, 'يناير: إيراد ٢١٥٠٠');
eq(jan.obligations, 27400, 'يناير: ٢٥٠٠٠ مرتبات + ٢٤٠٠ متكرر');
eq(jan.net, -5900, 'يناير: صافي −٥٩٠٠');
eq(jan.balance, 78900, 'يناير: الرصيد ٨٤٨٠٠ − ٥٩٠٠');

const mar = plan.rows[3];
same(mar.month, '2027-03', 'الشهر الرابع = مارس ٢٠٢٧');
eq(mar.manual_obligations, 30500, 'مارس: مرتبات ٢٥٠٠٠ + تأمينات ٤٠٠٠ + اشتراك ١٥٠٠');
const jun = plan.rows[6];
eq(jun.receivables, 2000, 'يونيو: فاتورة ٢٠٠٠');
eq(jun.manual_obligations, 29000, 'يونيو: تأمينات ربع سنوية (لا شهرية)');

// تسلسل الرصيد والصافي
let run = plan.opening_cash, chainOK = true, netOK = true, srcOK = true;
for (const r of plan.rows) {
  run = r2(run + r.net);
  if (Math.abs(run - r.balance) > 0.011) chainOK = false;
  if (Math.abs((r.revenue - r.obligations) - r.net) > 0.011) netOK = false;
  if (Math.abs((r.collect + r.manual_income) - r.revenue) > 0.011) srcOK = false;
  if (Math.abs((r.payables + r.manual_obligations + r.baseline) - r.obligations) > 0.011) srcOK = false;
}
ok(chainOK, 'الرصيد التراكمي متسلسل في الـ١٢ شهر');
ok(netOK, 'الصافي = إيراد − التزام في كل شهر');
ok(srcOK, 'كل شهر = مجموع مصادره بالظبط');

const sumRev = r2(plan.rows.reduce((s, r) => s + r.revenue, 0));
const sumObl = r2(plan.rows.reduce((s, r) => s + r.obligations, 0));
eq(plan.totals.revenue, sumRev, 'إجمالي الإيرادات = مجموع الشهور');
eq(plan.totals.obligations, sumObl, 'إجمالي الالتزامات = مجموع الشهور');
eq(plan.totals.closing, plan.rows[11].balance, 'رصيد آخر شهر = الرصيد الختامي');
eq(sumRev - sumObl, plan.totals.net, 'إجمالي الصافي = إيراد − التزام');
ok(plan.notes.some((n) => n.includes('9,000')), 'تنبيه بالمستحقات التي بعد الخطة');

// ---------- ٥) السيناريو ----------
console.log('\n== ٥) السيناريو ==');
const opt = CP.computePlan({ K, D, cashbook }, { months: 12, scenario: 'optimistic' });
eq(opt.collect_pct, 100, 'متفائل = تحصيل ١٠٠٪');
eq(opt.rows[0].collect, 8000, 'متفائل: ٨٠٠٠ بدل ٧٢٠٠');
eq(opt.rows[0].net, -14400, 'متفائل: الصافي −١٤٤٠٠');
eq(opt.rows[0].obligations, d.obligations, 'الالتزامات ما اتغيرتش بالسيناريو');
const half = CP.computePlan({ K, D, cashbook }, { months: 12, pct: 50 });
eq(half.rows[0].collect, 4000, 'نسبة مخصصة ٥٠٪ = ٤٠٠٠');

// ---------- ٦) الإعدادات والحذف ----------
console.log('\n== ٦) الإعدادات والحذف ==');
CP.saveItem(D, { id: i5.id, kind: 'income', bucket: 'other', title: 'دفعة مقدمة (معدلة)', amount: 6000, freq: 'once', start_month: '2027-01' }, 'acc-1');
const it5 = CP.listItems(D).find((x) => x.id === i5.id);
eq(it5.amount, 6000, 'تعديل بند: المبلغ اتغير');
ok(audits.some((a) => a.a === 'cash_plan_edit'), 'التعديل اتسجل في التدقيق');
CP.deleteItem(D, i4.id, 'admin-1');
ok(!CP.listItems(D).some((x) => x.id === i4.id), 'الأدمن حذف بند نهائيًا');
ok(audits.some((a) => a.a === 'cash_plan_delete'), 'الحذف اتسجل في التدقيق');

D.setSetting(CP.SETTINGS_KEY, { scenario: 'optimistic', collect_pct: 80, baseline: false, months: 6 });
const s = CP.settingsOf(D);
same(s.scenario, 'optimistic', 'الإعدادات اتحفظت');
const plan6 = CP.computePlan({ K, D, cashbook }, {});
eq(plan6.rows.length, 6, 'عدد الشهور من الإعدادات = ٦');
eq(plan6.rows[0].baseline, 0, 'المصروف المتكرر اتقفل من الإعدادات');
eq(plan6.collect_pct, 100, 'سيناريو الإعدادات متفائل');


// ---------- ٨) فحص الشل (نفس الذي يعمل على السيرفر: node cashproj.js --check) ----------
console.log('\n== ٨) فحص الشل --check ==');
D.setSetting(CP.SETTINGS_KEY, {});
const rc = CP.report({ K, D, cashbook });
ok(rc === 0, 'فحص الشل بيرجع نجاح على نفس البيانات');

// ---------- ٧) الرسم النهائي ----------
console.log('\n== ٧) جدول الخطة (سيناريو واقعي ٩٠٪) ==');
const f = (n) => (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
console.log('الشهر        إيرادات        التزامات       منها ثابت     الصافي        الرصيد');
for (const r of plan.rows) console.log([r.month, f(r.revenue), f(r.obligations), f(r.fixed), f(r.net), f(r.balance)].map((x) => String(x).padStart(13)).join(' '));
console.log('\nالافتتاحي: ' + f(plan.opening_cash) + ' · الختامي: ' + f(plan.totals.closing) + ' · أقل رصيد: ' + f(plan.totals.min_balance) + ' (' + plan.totals.min_month + ')');


// ---------- ٩) أيام السداد: تحصيل العميل بيتأخر بعد الاستحقاق ----------
console.log('\n== ٩) أيام السداد ==');
D.setSetting(CP.SETTINGS_KEY, {});
const pd20 = CP.computePlan({ K, D, cashbook }, { months: 12, pay_days: 20 });
eq(pd20.pay_days, 20, 'أيام السداد داخلة في الخطة');
eq(pd20.rows[0].receivables, 2000, 'ديسمبر: فضل المتأخر بس (٢٠٠٠) — فاتورة ٢٠ ديسمبر اتأخرت ٢٠ يوم');
eq(pd20.rows[1].receivables, 6000, 'يناير: فاتورة ٦٠٠٠ اللي استحقاقها ٢٠ ديسمبر + ٢٠ يوم');
eq(pd20.rows[2].receivables, 5000, 'فبراير: فاتورة ٥٠٠٠ اللي استحقاقها ١٥ يناير + ٢٠ يوم');
eq(pd20.auto.recv_shifted, 11000, 'المستحقات اللي شهرها اتحرك = ١١٠٠٠');
eq(pd20.totals.receivables, plan.totals.receivables, 'إجمالي المستحقات ما اتغيرش — الشهر بس اللي اتحرك');
eq(pd20.rows[0].collect, 1800, 'التحصيل ٩٠٪ من ٢٠٠٠ = ١٨٠٠');

// ---------- ١٠) الافتراضات مكتوبة على الشاشة ----------
console.log('\n== ١٠) الافتراضات ==');
const ak = (plan.assumptions || []).map((x) => x.key);
ok(['collect_pct', 'pay_days', 'fixed_monthly', 'min_cash', 'scenario'].every((k) => ak.includes(k)), 'الافتراضات الخمسة موجودة في الرد');
ok((plan.assumptions || []).every((x) => x.tpl && x.tpl_en && x.src && x.src.tpl && x.src.tpl_en), 'كل افتراض مكتوب بالعربي والإنجليزي ومعه مصدر قيمته');
eq(plan.assumptions.find((x) => x.key === 'collect_pct').value, 90, 'نسبة التحصيل في الافتراضات = ٩٠');
eq(plan.assumptions.find((x) => x.key === 'pay_days').value, 0, 'أيام السداد الافتراضية = ٠');
eq(plan.assumptions.find((x) => x.key === 'fixed_monthly').value, 2400, 'المصروفات الثابتة = المتوسط المحسوب ٢٤٠٠');
same(plan.baseline_detail.source, 'auto', 'مصدر الثابت = محسوب من المعتمد');
const fx = CP.computePlan({ K, D, cashbook }, { months: 12, fixed_monthly: 5000 });
eq(fx.rows[0].baseline, 5000, 'افتراض ثابت ٥٠٠٠ بيستخدم بدل المتوسط');
same(fx.rows[0].fixed_source, 'assumption', 'مصدر الثابت = افتراض مكتوب على الشاشة');
ok(fx.notes.some((x) => x.includes('5,000') && x.includes('2,400')), 'الملاحظات بتقول الفرق بين الافتراض والمتوسط المحسوب');
eq(fx.rows[0].obligations, r2(d.obligations + 2600), 'الافتراض بيدخل الالتزامات');
const mcal = CP.computePlan({ K, D, cashbook }, { months: 12, min_cash: 90000 });
ok(mcal.alert.count >= 1, 'تنبيه حد أمان الكاش بيظهر');
same(mcal.alert.first.month, '2026-12', 'أول شهر تحت الحد = ديسمبر (٨٤٨٠٠ < ٩٠٠٠٠)');
eq(mcal.alert.min_cash, 90000, 'حد الأمان زي ما اتحدد');

// ---------- ١١) مفيش بيانات كفاية للتوقع ----------
console.log('\n== ١١) مفيش بيانات كفاية ==');
const dir2 = require('./_drill').mk('cashproj-empty-');
const db2 = new DatabaseSync(path.join(dir2, 'app.db'));
const D2 = { db: db2, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, bump: () => {} };
const K2 = Object.assign({}, K, { computeAll: () => ({ R: { parties: [] }, today: TODAY }) });
const empty = CP.computePlan({ K: K2, D: D2, cashbook: () => ({ closing: 0 }) }, { months: 12 });
eq(empty.enough.ok, false, 'الحالة: مفيش بيانات كفاية');
eq(empty.rows.length, 0, 'مفيش شهور محسوبة — مفيش أرقام مخترعة');
ok((empty.enough.reasons || []).some((r) => r.code === 'no_data'), 'السبب مذكور: مفيش داتا');
ok((empty.enough.reasons || []).every((r) => r.tpl && r.tpl_en), 'كل سبب مكتوب عربي وإنجليزي');
eq(empty.totals.revenue, 0, 'الإجماليات أصفار مش أرقام مخترعة');
const nocash = CP.computePlan({ K: K2, D: D2, cashbook: () => { throw new Error('لا يوجد دفتر'); } }, { months: 12 });
ok((nocash.enough.reasons || []).some((r) => r.code === 'cashbook'), 'الخزينة لو ماقرتش: سبب صريح');
ok(nocash.notes.some((x) => x.includes('تعذر')), 'الخزينة لو ماقرتش: ملاحظة على الشاشة');

// ---------- ١٢) كل رقم له مصدر ----------
console.log('\n== ١٢) كل رقم له مصدر ==');
const missT = CP.missingTraces(plan);
eq(missT.length, 0, 'مفيش ولا رقم من غير مصدر في الخطة');
ok(CP.missingTraces(pd20).length === 0, 'ولا في خطة أيام السداد');
ok(CP.missingTraces(fx).length === 0, 'ولا في خطة الافتراض');
const trs = Object.entries(plan.traces || {});
ok(trs.length >= (12 * 16) + 9, 'عدد المصادر مغطي كل حقول الشهور والإجماليات (' + trs.length + ')');
ok(trs.every(([, t]) => t.tpl && /[\u0600-\u06FF]/.test(t.tpl)), 'كل مصدر فيه قالب عربي');
ok(trs.every(([, t]) => t.tpl_en && /[A-Za-z]/.test(t.tpl_en)), 'كل مصدر فيه قالب إنجليزي');
ok(trs.every(([, t]) => t.ref), 'كل مصدر فيه مرجع');
const rt = plan.traces['row.2026-12.revenue'];
ok(rt && Math.abs(rt.v - plan.rows[0].revenue) < 0.011, 'مصدر الإيراد بيطابق قيمة الإيراد');
ok(rt.tpl.includes('{collect}') && rt.tpl.includes('{manual}'), 'قالب المصدر بيشرح الحساب بمتغيراته');

// ---------- ١٣) عربي وإنجليزي ----------
console.log('\n== ١٣) عربي وإنجليزي ==');
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const seg = appSrc.slice(appSrc.indexOf('// CASH-PROJ-SCREEN-START'), appSrc.indexOf('// CASH-PROJ-SCREEN-END'));
const noComments = seg.replace(/^\s*\/\/.*$/gm, '');
const lits = [...noComments.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]);
const ARX = /[\u0600-\u06FF]/;
const uiKeys = [...new Set(lits.filter((x) => ARX.test(x)))];
// المولّد scripts/i18n-build.js بيكتب كومنت هيدر قبل window.I18N_EN= — بنشيله قبل التحليل
const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8').replace(/^\s*\/\*[\s\S]*?\*\/\s*/, '').replace(/^window\.I18N_EN=/, '').replace(/;\s*$/, ''));
const nk = (x) => String(x).replace(/\s+/g, ' ').trim();
const have = new Set(Object.keys(cat).map(nk));
const uiMiss = uiKeys.filter((k) => !have.has(nk(k)));
ok(uiKeys.length > 20, 'شاشة التوقعات فيها نصوص عربية (' + uiKeys.length + ')');
ok(uiMiss.length === 0, 'كل نص في الشاشة له ترجمة إنجليزية', uiMiss.slice(0, 5).join(' · '));
const backMsgs = [...fs.readFileSync(path.join(__dirname, '..', 'cashproj.js'), 'utf8').matchAll(/throw bad\('([^']*)'\)/g)].map((m) => m[1]).filter((x) => ARX.test(x));
ok(backMsgs.every((k) => have.has(nk(k))), 'رسائل الرفض من السيرفر ليها ترجمة');

fs.rmSync(dir, { recursive: true, force: true });
console.log('\n' + (fails ? `✗ فشل ${fails} فحص` : '✓ كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
