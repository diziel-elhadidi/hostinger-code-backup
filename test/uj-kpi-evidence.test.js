'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — بنود المؤشرات والتقارير
//   UJ-RP-1 (٢٥١) لوحة المؤشرات · UJ-RP-4 (٢٧١) استخدام العربية
//   UJ-RP-6 (٣٦٣) الالتزام والتقرير الشهري · UJ-RP-7 (٣٦٤) المؤشرات كنسب
//   UJ-RP-8 (٣٦٥) لوحة المؤشرات الموحدة
//
// إدخال حقيقي في جداول النظام (offers · operations · trucks · parties)،
// وقراءة من نفس المسارات اللي الشاشات بتنادي عليها: /api/kpis · /api/kpi · /api/kpi/report · /api/kpi/inline
// الأرقام المتوقعة محسوبة بالإيد:
//   الشهر الحالي: ٣ نقلات مسلَّمة (٢ في الميعاد، ١ متأخرة) + ١ مفتوحة + ١ ملغاة
//   الشهر السابق: نقلة واحدة مسلَّمة
//   كل نقلة: عميل ١٠٠٠ × ٢٠ = ٢٠٠٠٠ · مورد ٨٠٠ × ٢٠ = ١٦٠٠٠ · هامش ٤٠٠٠
// ============================================================================
const H = require('./_evharness').boot('kpi');
const { ok, ins, call, db } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const MONTH = TODAY.slice(0, 7);
const prevMonth = (() => { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return d.getFullYear() + '-' + p2(d.getMonth() + 1); })();

// ---------- إدخال حقيقي ----------
ins('parties', { code: 'EV-C1', name: 'شركة العميل الأولى', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', sales_emp: '', is_test: 0 });
ins('parties', { code: 'EV-C2', name: 'شركة العميل الثانية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', sales_emp: '', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد النقل', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T2', head_plate: 'EV-T2', status: 'متاحة', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T3', head_plate: 'EV-T3', status: 'متاحة', tons: 30, base_place: 'طنطا', work_areas: 'الغربية', type: 'فرش', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });

const of = (code, client, from, to) => ins('offers', { code, date: TODAY, client, from_place: from, to_place: to, tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
of('EV-OF1', 'EV-C1', 'القاهرة', 'الإسكندرية');
of('EV-OF2', 'EV-C2', 'القاهرة', 'أسيوط');
of('EV-OF3', 'EV-C1', 'طنطا', 'المنصورة');

const op = (o) => ins('operations', Object.assign({
  c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا'
}, o));
op({ code: 'EV-OP1', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: MONTH + '-02', delivery_date: MONTH + '-03', on_time: 'نعم', agreed_price: 20000 });
op({ code: 'EV-OP2', offer: 'EV-OF2', truck: 'EV-T2', status: 'تم التسليم', start_date: MONTH + '-05', delivery_date: MONTH + '-06', on_time: 'نعم', agreed_price: 20000 });
op({ code: 'EV-OP3', offer: 'EV-OF3', truck: 'EV-T3', status: 'تم التسليم', start_date: MONTH + '-08', delivery_date: MONTH + '-08', on_time: 'لا', agreed_price: 20000 });
op({ code: 'EV-OP4', offer: 'EV-OF1', truck: 'EV-T1', status: 'جاري التنفيذ', start_date: MONTH + '-12', delivery_date: '', on_time: '' });
op({ code: 'EV-OP5', offer: 'EV-OF2', truck: 'EV-T3', status: 'ملغاة', start_date: MONTH + '-15', delivery_date: MONTH + '-15', on_time: '' });
op({ code: 'EV-OP0', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: prevMonth + '-10', delivery_date: prevMonth + '-11', on_time: 'نعم', agreed_price: 20000 });

const admin = H.user('ev-admin', 'admin');
const C = H.sess(admin);

(async () => {
  // ===================== UJ-RP-1 (٢٥١): لوحة المؤشرات /api/kpis =====================
  H.T.item = 'UJ-RP-1 (٢٥١)';
  const k7 = await call('GET', '/api/kpis?period=' + MONTH, { cookie: C });
  ok('GET /api/kpis بيرد ٢٠٠', k7.status === 200, k7.status + ' ' + k7.body.slice(0, 160));
  const list = (k7.json && k7.json.kpis) || [];
  ok('اللوحة فيها ٧ مؤشرات كل واحد بتعريفه', list.length === 7 && list.every((k) => k.key && k.definition), JSON.stringify(list.map((k) => k.key)));
  const g = (k) => (list.find((x) => x.key === k) || {}).value;
  ok('نقلات الشهر = ٣ (الملغاة والمفتوحة مش محسوبين)', g('trips_month') === 3, g('trips_month'));
  ok('التسليم في الميعاد = ٦٦.٧٪ (٢ من ٣)', g('on_time_pct') === 66.7, g('on_time_pct'));
  ok('عملاء نشطين = ٢', g('active_clients') === 2, g('active_clients'));
  ok('متوسط هامش النقلة = ٤٠٠٠ (٢٠٠٠٠ − ١٦٠٠٠)', g('avg_margin') === 4000, g('avg_margin'));

  // ===================== UJ-RP-8 (٣٦٥): لوحة موحدة /api/kpi =====================
  H.T.item = 'UJ-RP-8 (٣٦٥)';
  const d = await call('GET', '/api/kpi?month=' + MONTH, { cookie: C });
  ok('GET /api/kpi بيرد ٢٠٠', d.status === 200, d.status + ' ' + d.body.slice(0, 160));
  const cards = (d.json && d.json.cards) || [];
  ok('كل المؤشرات في لوحة واحدة (٦ كروت على الأقل)', cards.length >= 6, cards.length);
  ok('كل كارت فيه قيمة وهدف وحالة', cards.every((c) => 'value' in c && 'status' in c && 'delta' in c), JSON.stringify(cards.map((c) => c.key)));
  ok('كارت النقلات المنفذة = ٣', (cards.find((c) => c.key === 'ops') || {}).value === 3, (cards.find((c) => c.key === 'ops') || {}).value);
  ok('كارت الهامش = ١٢٠٠٠ جنيه (إيراد ٦٠٠٠٠ − تكلفة ٤٨٠٠٠)', (cards.find((c) => c.key === 'margin_pct') || {}).hint === '12000 من 60000', (cards.find((c) => c.key === 'margin_pct') || {}).hint);
  ok('سلسلة ٦ شهور موجودة للرسم', Array.isArray(d.json && d.json.series) && d.json.series.length === 6, d.json && d.json.series && d.json.series.length);

  // ===================== UJ-RP-4 (٢٧١): استخدام العربية =====================
  H.T.item = 'UJ-RP-4 (٢٧١)';
  const cur = (d.json && d.json.current) || {};
  const ut = cur.utilization || {};
  ok('عدد العربيات في التقرير = ٣', ut.trucks === 3, JSON.stringify({ trucks: ut.trucks, used: ut.used, rows: (ut.rows || []).length }));
  ok('عربيات اشتغلت = ٣', ut.used === 3, ut.used);
  const t1 = (ut.rows || []).find((r) => r.code === 'EV-T1');
  ok('EV-T1 اشتغلت ٣ أيام في الشهر (٢–٣ + ١٢ مفتوحة)', t1 && t1.busy_days === 3, t1 && JSON.stringify({ busy_days: t1.busy_days, pct: t1.pct }));
  ok('نسبة استخدام EV-T1 محسوبة من أيام الشهر', t1 && t1.pct === Math.round(3 / cur.days * 1000) / 10, t1 && t1.pct);

  // ===================== UJ-RP-6 (٣٦٣): الالتزام والتقرير الشهري =====================
  H.T.item = 'UJ-RP-6 (٣٦٣)';
  const opsCard = cards.find((c) => c.key === 'ops') || {};
  ok('الفرق عن الشهر السابق = +٢ نقلة (٣ مقابل ١)', opsCard.delta === 2, JSON.stringify({ delta: opsCard.delta, prev: (d.json.previous || {}).delivered }));
  const rep = await call('GET', '/api/kpi/report?month=' + MONTH, { cookie: C });
  ok('GET /api/kpi/report بيرد ٢٠٠', rep.status === 200, rep.status);
  ok('التقرير: ٣ نقلات منفذة · إيراد ٦٠٠٠٠ · تكلفة ٤٨٠٠٠ · هامش ١٢٠٠٠', rep.json && rep.json.volume && rep.json.volume.delivered === 3 && rep.json.volume.revenue === 60000 && rep.json.volume.cost === 48000 && rep.json.volume.margin === 12000, rep.json && JSON.stringify(rep.json.volume));
  const rc = (rep.json && rep.json.clients) || [];
  ok('التقرير يرتب العملاء بالإيراد (العميل الأول ٢ نقلة)', rc[0] && rc[0].key === 'شركة العميل الأولى' && rc[0].ops === 2, JSON.stringify(rc.map((x) => ({ k: x.key, ops: x.ops }))));

  // ===================== UJ-RP-7 (٣٦٤): المؤشرات كنسب =====================
  H.T.item = 'UJ-RP-7 (٣٦٤)';
  const inl = await call('GET', '/api/kpi/inline?e=parties&codes=EV-C1&month=' + MONTH, { cookie: C });
  ok('GET /api/kpi/inline بيرد ٢٠٠', inl.status === 200, inl.status);
  const row = inl.json && inl.json.rows && inl.json.rows['EV-C1'];
  ok('نسب العميل على شاشته: ٢ نقلة و٥٠٪ في الميعاد', !!row && row.ops === 2 && row.rated === 2 && row.on_time_pct === 50, JSON.stringify(inl.json && inl.json.rows));
  const inT = await call('GET', '/api/kpi/inline?e=trucks&codes=EV-T1&month=' + MONTH, { cookie: C });
  const trow = inT.json && inT.json.rows && inT.json.rows['EV-T1'];
  ok('نسبة استخدام العربية على شاشتها = ٩.٧٪ (٣ من ٣١ يوم)', !!trow && trow.pct === 9.7, JSON.stringify(inT.json && inT.json.rows));

  H.done('kpi · ' + MONTH);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
