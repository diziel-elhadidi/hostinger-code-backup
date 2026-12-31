'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// test/kpi.test.js — محرك المؤشرات (kpi.js) على المخطط الحقيقي.
//
// 2026-12-21 (أمر main بعد تقرير دليل السلوك): النسخة القديمة كانت بتبني جداول مصنوعة
// بأعمدة مش موجودة (operations.client / client_name / c_amt / s_payable) وnoTest: () => ''
// — يعني بتثبت كود على مخطط مش موجود. النسخة دي بتشتغل على schema.sql الكامل
// وبتحسب الأرقام بالإيد من نفس الصفوف اللي دخلناها.
//
//   node test/kpi.test.js
// ============================================================================
const H = require('./_evharness').boot('kpi-unit');
const { ok, ins, db } = H;
const K = require('../kpi');

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const MONTH = now.getFullYear() + '-' + p2(now.getMonth() + 1);
const D = (n) => MONTH + '-' + p2(n);
const prev = (() => { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1); })();

// ---------- إدخال حقيقي ----------
ins('employees', { code: 'E1', name: 'أحمد', status: 'نشط' });
ins('employees', { code: 'E2', name: 'سارة', status: 'نشط' });
ins('parties', { code: 'EV-C1', name: 'شركة أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', sales_emp: 'E1', is_test: 0 });
ins('parties', { code: 'EV-C2', name: 'شركة ب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', sales_emp: 'E2', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T2', head_plate: 'EV-T2', status: 'في عملية', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF1', date: D(1), client: 'EV-C1', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF2', date: D(2), client: 'EV-C2', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF3', date: D(3), client: 'EV-C1', from_place: 'طنطا', to_place: 'المنصورة', tons: 10, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });

const op = (o) => ins('operations', Object.assign({ c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا', qty_plan: 20 }, o));
op({ code: 'EV-OP1', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: D(2), delivery_date: D(3), on_time: 'نعم', c_rate: 1000, s_rate: 800 });          // 20000 / 16000
op({ code: 'EV-OP2', offer: 'EV-OF2', truck: 'EV-T2', status: 'مقفلة مالياً', start_date: D(5), delivery_date: D(6), on_time: 'لا', c_rate: 1000, s_rate: 800, load_weight: 20, unload_weight: 19.5 }); // 20000 / 16000
op({ code: 'EV-OP3', offer: 'EV-OF3', truck: 'EV-T1', status: 'تم التسليم', start_date: D(8), delivery_date: D(8), on_time: '', c_rate: 500, s_rate: 400, qty_plan: 10 });        // 5000 / 4000
op({ code: 'EV-OP4', offer: 'EV-OF1', truck: 'EV-T2', status: 'جاري التنفيذ', start_date: D(12), delivery_date: '', on_time: '', c_rate: 1000, s_rate: 800 });
op({ code: 'EV-OP5', offer: 'EV-OF2', truck: 'EV-T1', status: 'ملغاة', start_date: D(15), delivery_date: D(15), on_time: '', c_rate: 1000, s_rate: 800 });
// نقلة الشهر السابق (للمقارنة)
op({ code: 'EV-OP0', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: prev + '-10', delivery_date: prev + '-11', on_time: 'نعم', c_rate: 1000, s_rate: 800 });

ins('shortages', { code: 'EV-SH1', date: D(3), operation: 'EV-OP1', status: 'معتمد', c_amount: 500, s_amount: 0, is_test: 0 });
ins('shortages', { code: 'EV-SH2', date: D(8), operation: 'EV-OP3', status: 'مرفوض', c_amount: 900, s_amount: 0, is_test: 0 });
// UJ-SLS-6 / kpi: قاعدة closeguard (مفيش إغلاق من غير دليل معتمد) بتمنع إدخال مهمة «مكتملة» على طول.
// الفيكستشر بقى بيدخل المهمة مفتوحة، يزرع دليل معتمد في task_proofs، وبعدها يقفلها — زي مسار المنتج.
const task = (code, status, assignee, assigneeName, due, doneAt) => {
  const done = status === 'مكتملة';
  const r = ins('tasks', { code, title: 'مهمة ' + code, status: done ? 'قيد التنفيذ' : status, assignee, assignee_name: assigneeName, due, done_at: done ? '' : doneAt });
  if (done) {
    try { ins('task_proofs', { task_code: code, kind: 'file', ref: 'shot-' + code + '.png', note: 'دليل اختبار', by: 'ev-admin', at: doneAt || due }); } catch (e) { }
    try { db.prepare("UPDATE tasks SET status='مكتملة', done_at=? WHERE code=?").run(doneAt || due, code); } catch (e) { console.log('KPI_CLOSE_ERR ' + code + ': ' + e.message); }
  }
  return r;
};
task('TK1', 'مكتملة', 'E1', 'أحمد', D(5), D(4));
task('TK2', 'مكتملة', 'E1', 'أحمد', D(8), D(10));
task('TK3', 'قيد التنفيذ', 'E2', 'سارة', D(1), '');

// ---------- الملخص ----------
const s = K.summary(MONTH);
ok('نقلات الشهر = ٥ (بما فيها المفتوحة والملغاة)', s.ops === 5, s.ops);
ok('المنفّذة = ٣', s.delivered === 3, s.delivered);
ok('المفتوحة = ١ والملغاة = ١', s.open === 1 && s.cancelled === 1, JSON.stringify({ open: s.open, cancelled: s.cancelled }));
ok('الإيراد = ٤٥٠٠٠ (٢٠+٢٠+٥ آلاف)', s.revenue === 45000, s.revenue);
ok('التكلفة = ٣٦٠٠٠ (١٦+١٦+٤ آلاف)', s.cost === 36000, s.cost);
ok('الهامش = ٩٠٠٠ ونسبته ٢٠٪', s.margin === 9000 && s.margin_pct === 20, JSON.stringify({ margin: s.margin, pct: s.margin_pct }));

// RP-1 الالتزام
ok('RP-1 المقيَّم = ٢ · في الميعاد = ١ · بدون تحديد = ١', s.on_time.rated === 2 && s.on_time.on_time === 1 && s.on_time.unrated === 1, JSON.stringify(s.on_time));
ok('RP-1 نسبة الالتزام = ٥٠٪', s.on_time_pct === 50, s.on_time_pct);

// RP-2 العجز
ok('RP-2 نقلتين عليهم عجز (بلاغ معتمد + فرق وزن)', s.deficit.ops === 2, s.deficit.ops);
ok('RP-2 مبلغ العجز = ٥٠٠ (المرفوض مستبعد)', s.deficit.amount === 500, s.deficit.amount);
ok('RP-2 نسبة العجز من النقلات = ٦٦.٧٪', s.deficit_pct === 66.7, s.deficit_pct);

// RP-4 الاستخدام
ok('RP-4 عربيتين شغالين ومفيش عاطل', s.utilization.trucks === 2 && s.utilization.used === 2 && s.utilization.idle === 0, JSON.stringify({ trucks: s.utilization.trucks, used: s.utilization.used, idle: s.utilization.idle }));
const t1 = s.utilization.rows.find((r) => r.code === 'EV-T1');
ok('RP-4 EV-T1 اشتغلت ٣ أيام (٢–٣ و٨)', t1 && t1.busy_days === 3, t1 && t1.busy_days);

// ---------- اللوحة الموحدة (RP-8) + الفرق عن الشهر السابق (RP-6) ----------
const d = K.dashboard(MONTH);
ok('اللوحة فيها الـ٦ كروت الأساسية', d.cards.length >= 6 && ['on_time','deficit','utilization','margin_pct','ops','revenue'].every((k) => d.cards.some((c) => c.key === k)), JSON.stringify(d.cards.map((c) => c.key)));
ok('كارت الالتزام = ٥٠٪ وحالته bad (أقل من ٨٠٪ من الهدف)', d.cards.find((c) => c.key === 'on_time').value === 50 && d.cards.find((c) => c.key === 'on_time').status === 'bad', JSON.stringify(d.cards.find((c) => c.key === 'on_time')));
ok('كارت العجز = ٦٦.٧٪ وحالته bad', d.cards.find((c) => c.key === 'deficit').value === 66.7 && d.cards.find((c) => c.key === 'deficit').status === 'bad', JSON.stringify(d.cards.find((c) => c.key === 'deficit')));
ok('RP-6 الفرق عن الشهر السابق = +٢ نقلة', d.cards.find((c) => c.key === 'ops').delta === 2, d.cards.find((c) => c.key === 'ops').delta);
ok('سلسلة ٦ شهور وآخرها الشهر الحالي', d.series.length === 6 && d.series[5].month === MONTH, d.series[5].month);

// ---------- المبيعات (UJ-SLS-6) ----------
const b = K.salesBoard(MONTH);
ok('المبيعات: ٣ نقلات لموظفين اتنين', b.totals.ops === 3 && b.totals.employees === 2, JSON.stringify(b.totals));
const ah = b.rows.find((r) => r.name === 'أحمد');
ok('مبيعات أحمد = ٢٥٠٠٠ على عميل واحد', ah && ah.revenue === 25000 && ah.clients === 1, ah && JSON.stringify({ revenue: ah.revenue, clients: ah.clients }));
const sa = b.rows.find((r) => r.name === 'سارة');
ok('مبيعات سارة = ٢٠٠٠٠ ونصيبها ٤٤.٤٪', sa && sa.revenue === 20000 && sa.share_pct === 44.4, sa && JSON.stringify({ revenue: sa.revenue, share: sa.share_pct }));

// ---------- المهام (UJ-PLN-11) ----------
const tp = K.taskProductivity(MONTH);
ok('المهام: ٣ إجمالي و٢ مكتملة', tp.totals.total === 3 && tp.totals.done === 2, JSON.stringify(tp.totals));
ok('المهام: الالتزام بالموعد ٥٠٪ (واحدة في الميعاد وواحدة متأخرة)', tp.totals.on_time_pct === 50, tp.totals.on_time_pct);

// ---------- التقرير الشهري (RP-9) ----------
const rp = K.report(MONTH);
ok('التقرير: أكبر عميل «شركة أ» بـ٢٥٠٠٠', rp.clients[0] && rp.clients[0].key === 'شركة أ' && rp.clients[0].revenue === 25000, JSON.stringify(rp.clients.map((x) => ({ k: x.key, rev: x.revenue }))));
ok('التقرير: الخطوط متجمعة بالخط الحقيقي', rp.routes.length === 3 && rp.routes.every((x) => !String(x.key).includes('?')), JSON.stringify(rp.routes.map((x) => x.key)));
ok('التقرير: تنبيهات (التزام + عجز)', rp.alerts.length >= 2, JSON.stringify(rp.alerts.map((a) => a.level)));

// ---------- الأهداف (settings.kpi) ----------
const st = K.saveTargets({ on_time_target: 85, deficit_target: 3 }, { username: 'ev-admin' });
ok('حفظ هدف الالتزام ٨٥', st.targets.on_time_target === 85, st.targets.on_time_target);
ok('القراءة من الإعدادات بعد الحفظ', K.cfg().on_time_target === 85, K.cfg().on_time_target);
ok('الافتراضي الباقي مش اتغيّر (SLA ٤٨ ساعة)', K.cfg().ticket_sla_hours === 48, K.cfg().ticket_sla_hours);

H.done('kpi unit · ' + MONTH);
