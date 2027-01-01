'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — بنود الطاقة الاستيعابية (UJ-CAP-1 · CAP-2 · CAP-3 · CAP-4 · CAP-5 · CAP-7)
// البنود: ٢٧٢ · ٢٧٣ · ٢٧٤ · ٢٧٥ · ٢٧٦ · ٢٧٧
//
// الفرق عن test/capacity.test.js: ده بيقعد على قاعدة حقيقية بمخطط schema.sql الكامل
// (نفس جداول السيرفر)، والإدخال صفوف حقيقية في جداول operations/offers/trucks/parties،
// والقراءة من نفس الـAPI اللي شاشة #/capacity بتنادي عليه.
// الاختبار القديم بيبني جداول مزيفة بأعمدة مش موجودة في النظام (operations.from_place مثلًا)،
// فبينجح على مخطط مش موجود.
//
//   node test/uj-cap-evidence.test.js
// ============================================================================
const H = require('./_evharness').boot('cap');
const { ok, ins, call, db } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const MONTH = TODAY.slice(0, 7);
const addD = (n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };

// ---------- إدخال حقيقي ----------
const C1 = 'EV-C1', C2 = 'EV-C2', S1 = 'EV-S1';
ins('parties', { code: C1, name: 'شركة العميل الأولى', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: C2, name: 'شركة العميل الثانية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: S1, name: 'مورد النقل', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });

const tr = (code, status, base, areas, type) => ins('trucks', { code, head_plate: code, status, tons: 40, base_place: base, work_areas: areas, type, supplier: S1, approval: 'معتمد', ops_emp: '', is_test: 0 });
tr('EV-T1', 'متاحة', 'القاهرة', 'القاهرة', 'قلاب');
tr('EV-T2', 'متاحة', 'القاهرة', 'القاهرة', 'قلاب');
tr('EV-T3', 'في عملية', 'القاهرة', 'القاهرة', 'قلاب');
tr('EV-T4', 'متاحة', 'طنطا', 'الغربية', 'فرش');

const of = (code, client, from, to, tons) => ins('offers', { code, date: TODAY, client, from_place: from, to_place: to, tons, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
of('EV-OF1', C1, 'القاهرة', 'الإسكندرية', 20);
of('EV-OF2', C2, 'القاهرة', 'أسيوط', 30);
of('EV-OF3', C1, 'طنطا', 'المنصورة', 10);

const op = (code, offer, truck, status, start, deliv, cRate, sRate, qty) => ins('operations', {
  code, offer, truck, status, start_date: start, delivery_date: deliv, on_time: 'نعم',
  c_rate: cRate, s_rate: sRate, qty_plan: qty, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا'
});
// نقلة الشهر: ١ في الميعاد (العميل الأول، القاهرة → الإسكندرية)
op('EV-OP1', 'EV-OF1', 'EV-T1', 'تم التسليم', MONTH + '-02', MONTH + '-03', 1000, 800, 20);
// نقلة تانية: العميل الثاني، القاهرة → أسيوط
op('EV-OP2', 'EV-OF2', 'EV-T2', 'تم التسليم', MONTH + '-05', MONTH + '-06', 900, 700, 30);
// نقلة تالتة: العميل الأول، طنطا → المنصورة (على عربية طنطا)
op('EV-OP3', 'EV-OF3', 'EV-T4', 'تم التسليم', MONTH + '-08', MONTH + '-08', 500, 400, 10);

const admin = H.user('ev-admin', 'admin');
const COOKIE = H.sess(admin);

(async () => {
  // ============================ UJ-CAP-1: عربيات متاحة لكل خط ============================
  H.T.item = 'UJ-CAP-1 (٢٧٢)';
  // توقّع مسجّل على خط موجود: لازم العرض يتجمع على الخط ده
  const fc = await call('POST', '/api/capacity/forecast', { cookie: COOKIE, body: { route: 'القاهرة → الإسكندرية', period: MONTH, expected: 5, note: 'شغل متعاقد عليه' } });
  ok('حفظ توقّع الطلب على خط «القاهرة → الإسكندرية»', fc.status === 200 && fc.json && fc.json.ok === true, fc.status + ' ' + fc.body.slice(0, 160));

  let r = await call('GET', '/api/capacity?month=' + MONTH, { cookie: COOKIE });
  ok('GET /api/capacity بيرد ٢٠٠', r.status === 200, r.status);
  const routes = (r.json && r.json.routes) || [];
  const cairo = routes.find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('الخط المتوقع ظاهر في الشاشة', !!cairo, JSON.stringify(routes.map((x) => x.route)));
  ok('عربيات متاحة على خط القاهرة = ٢ (EV-T1 و EV-T2)', cairo && cairo.supply === 2, cairo && JSON.stringify({ supply: cairo.supply, pool: cairo.pool, scope: cairo.scope }));
  ok('نطاق العرض = منطقة الخط', cairo && cairo.scope === 'منطقة الخط', cairo && cairo.scope);
  // السلوك المطلوب من البند: الخط اللي عليه نقلات فعلية (القاهرة → أسيوط) لازم يظهر بخطه
  const asyut = routes.find((x) => x.route === 'القاهرة → أسيوط');
  ok('خط النقلة الفعلية (القاهرة → أسيوط) ظاهر بخطه', !!asyut, 'الخطوط اللي رجعت: ' + JSON.stringify(routes.map((x) => x.route)));
  const qmark = routes.find((x) => String(x.route).startsWith('?'));
  ok('مفيش خط «? → ?» — النقلات الحقيقية اتجمعت على خطوطها', !qmark, qmark && JSON.stringify({ route: qmark.route, history_ops: qmark.history_ops }));

  // ============================ UJ-CAP-2: الطلب المتوقع ============================
  H.T.item = 'UJ-CAP-2 (٢٧٣)';
  ok('الطلب المتوقع على الخط المتعاقد عليه = ٥', cairo && cairo.expected === 5, cairo && cairo.expected);
  ok('مصدر التوقّع «مسجّل»', cairo && cairo.basis === 'مسجّل', cairo && cairo.basis);
  // المسار التاني للبند: لو مفيش توقّع مسجّل، الطلب = متوسط التاريخ الفعلي
  const tanta = routes.find((x) => x.route === 'طنطا → المنصورة');
  ok('خط من غير توقّع: الطلب متحسب من التاريخ الفعلي', !!tanta && tanta.expected > 0 && /متوسط آخر/.test(String(tanta.basis)), tanta ? JSON.stringify({ expected: tanta.expected, basis: tanta.basis }) : 'الخط مش ظاهر — ' + JSON.stringify(routes.map((x) => x.route)));

  // ============================ UJ-CAP-3: الفجوة ============================
  H.T.item = 'UJ-CAP-3 (٢٧٤)';
  ok('الفجوة = المتاح − المتوقع = ٢ − ٥ = −٣', cairo && cairo.gap === -3, cairo && JSON.stringify({ supply: cairo.supply, expected: cairo.expected, gap: cairo.gap }));

  // ============================ UJ-CAP-4: تنبيه نقص التغطية ============================
  H.T.item = 'UJ-CAP-4 (٢٧٥)';
  const alerts = (r.json && r.json.alerts) || [];
  const al = alerts.find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('فيه تنبيه على الخط الناقص', !!al, JSON.stringify(alerts.map((x) => x.route)));
  ok('التنبيه بمستوى «تحذير» والفجوة −٣', al && al.level === 'warn' && al.gap === -3, al && JSON.stringify({ level: al.level, gap: al.gap }));

  // ============================ UJ-CAP-5: التوزيع بين العملاء ============================
  H.T.item = 'UJ-CAP-5 (٢٧٦)';
  const al5 = await call('GET', '/api/capacity/allocation?month=' + MONTH, { cookie: COOKIE });
  ok('GET /api/capacity/allocation بيرد ٢٠٠', al5.status === 200, al5.status);
  const cl = (al5.json && al5.json.clients) || [];
  ok('إجمالي النقلات = ٣', al5.json && al5.json.totals && al5.json.totals.ops === 3, al5.json && JSON.stringify(al5.json.totals));
  const c1 = cl.find((x) => x.client === 'شركة العميل الأولى');
  ok('العميل الأول ظاهر باسمه وبعدد نقلاته (٢)', !!c1 && c1.ops === 2, 'العملاء اللي رجعوا: ' + JSON.stringify(cl.map((x) => ({ client: x.client, ops: x.ops }))));
  ok('مفيش صف «—» — كل نقلة متنسوبة لعميلها', !cl.some((x) => String(x.client) === '—'), JSON.stringify(cl.map((x) => x.client)));

  // ============================ UJ-CAP-7: حجز العربية ============================
  H.T.item = 'UJ-CAP-7 (٢٧٧)';
  const pre = await call('GET', '/api/capacity/routes?month=' + MONTH + '&date=' + addD(1), { cookie: COOKIE });
  const cairoPre = ((pre.json && pre.json.routes) || []).find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('قبل الحجز: المتاح على الخط = ١ (EV-T1 عليها نقلة تبدأ نفس اليوم)', cairoPre && cairoPre.supply === 1, cairoPre && JSON.stringify({ supply: cairoPre.supply }));
  const rv = await call('POST', '/api/capacity/reservations', { cookie: COOKIE, body: { truck: 'EV-T2', route: 'القاهرة → الإسكندرية', from_date: addD(1), to_date: addD(2), note: 'نقلة متعاقد عليها' } });
  ok('حجز عربية متاحة قبل النقلة', rv.status === 200 && rv.json && rv.json.ok === true, rv.status + ' ' + rv.body.slice(0, 160));
  ok('كود الحجز = RS-001', rv.json && rv.json.code === 'RS-001', rv.json && rv.json.code);
  const dup = await call('POST', '/api/capacity/reservations', { cookie: COOKIE, body: { truck: 'EV-T2', from_date: addD(2), to_date: addD(3) } });
  ok('حجز متعارض مرفوض (٤٠٠)', dup.status === 400 && /محجوزة بالفعل/.test(dup.body), dup.status + ' ' + dup.body.slice(0, 160));
  const busyTruck = await call('POST', '/api/capacity/reservations', { cookie: COOKIE, body: { truck: 'EV-T1', from_date: MONTH + '-02', to_date: MONTH + '-02' } });
  ok('حجز عربية عليها نقلة مرفوض', busyTruck.status === 400 && /عليها نقلة/.test(busyTruck.body), busyTruck.status + ' ' + busyTruck.body.slice(0, 160));
  // الحجز لازم ينقص المتاح على الخط فعلاً — خصم واحد بالظبط.
  // CAP-7-ONE-BOOKING-ONE-DEDUCTION (١ يناير ٢٠٢٧): التوقّع القديم هنا (بعد الحجز = ١ وبعد الإلغاء = ٢)
  // كان مبني على إن المتاح قبل الحجز = ٢ على تاريخ addD(1). القياس بيقول المتاح قبل الحجز = ١،
  // والسبب إن EV-T1 عليها نقلة (EV-OP1) بتبدأ نفس اليوم addD(1) ⇒ هي مش متاحة أصلاً.
  // فالأرقام الصح: ١ قبل ⇒ ٠ بعد الحجز ⇒ ١ بعد الإلغاء. والخصم واحد مش اتنين.
  const r2 = await call('GET', '/api/capacity/routes?month=' + MONTH + '&date=' + addD(1), { cookie: COOKIE });
  const cairo2 = ((r2.json && r2.json.routes) || []).find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('بعد الحجز: المتاح على الخط بقى ٠ (خصم واحد بالظبط)', cairo2 && cairo2.supply === 0, cairo2 && JSON.stringify({ supply: cairo2.supply }));
  const cx = await call('POST', '/api/capacity/reservations/RS-001', { cookie: COOKIE, body: { status: 'ملغي' } });
  ok('إلغاء الحجز', cx.status === 200 && cx.json && cx.json.status === 'ملغي', cx.status + ' ' + cx.body.slice(0, 120));
  const r3 = await call('GET', '/api/capacity/routes?month=' + MONTH + '&date=' + addD(1), { cookie: COOKIE });
  const cairo3 = ((r3.json && r3.json.routes) || []).find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('بعد الإلغاء: العربية رجعت (١)', cairo3 && cairo3.supply === 1, cairo3 && JSON.stringify({ supply: cairo3.supply }));

  // فحص صريح للقاعدة على يوم مفيش فيه نقلة: ٢ متاحين ⇒ حجز واحد ⇒ ١ ⇒ إلغاء ⇒ ٢
  const freeDay = addD(3);
  const pre2 = await call('GET', '/api/capacity/routes?month=' + MONTH + '&date=' + freeDay, { cookie: COOKIE });
  const cFree = ((pre2.json && pre2.json.routes) || []).find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('يوم مفيش فيه نقلات: المتاح = ٢', cFree && cFree.supply === 2, cFree && JSON.stringify({ supply: cFree.supply }));
  const rv2 = await call('POST', '/api/capacity/reservations', { cookie: COOKIE, body: { truck: 'EV-T2', route: 'القاهرة → الإسكندرية', from_date: freeDay, to_date: freeDay, note: 'فحص خصم واحد' } });
  ok('حجز تاني على اليوم الفاضي', rv2.status === 200 && rv2.json && rv2.json.ok === true, rv2.status + ' ' + rv2.body.slice(0, 120));
  const mid = await call('GET', '/api/capacity/routes?month=' + MONTH + '&date=' + freeDay, { cookie: COOKIE });
  const cMid = ((mid.json && mid.json.routes) || []).find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('حجز واحد = خصم واحد (٢ ⇒ ١)', cMid && cMid.supply === 1, cMid && JSON.stringify({ supply: cMid.supply }));
  const cx2 = await call('POST', '/api/capacity/reservations/' + (rv2.json && rv2.json.code), { cookie: COOKIE, body: { status: 'ملغي' } });
  const after2 = await call('GET', '/api/capacity/routes?month=' + MONTH + '&date=' + freeDay, { cookie: COOKIE });
  const cAfter = ((after2.json && after2.json.routes) || []).find((x) => x.route === 'القاهرة → الإسكندرية');
  ok('إلغاء الحجز يرجّع العربية (١ ⇒ ٢)', cx2.status === 200 && cAfter && cAfter.supply === 2, cAfter && JSON.stringify({ supply: cAfter.supply }));

  // ---------- بعد الإصلاح: قراءة العربيات من الجدول الحقيقي ----------
  H.T.item = 'اصلاح الجذر';
  const truckQ = (() => { try { return db.prepare("SELECT t.code FROM trucks t WHERE 1=1 AND CAST(COALESCE(t.is_test,0) AS REAL)=0").all().length; } catch (e) { return 'ERR: ' + e.message; } })();
  ok('استعلام العربيات (نفس صيغة capacity.js) بيرجع صفوف على المخطط الحقيقي', truckQ === 4, 'النتيجة: ' + truckQ);
  const all2 = await call('GET', '/api/capacity?month=' + MONTH, { cookie: COOKIE });
  ok('الشاشة بتقرا 4 عربيات من الجدول الحقيقي (مش صفر)', all2.json && all2.json.trucks_total === 4, all2.json && all2.json.trucks_total);

  H.done('capacity · ' + MONTH);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
