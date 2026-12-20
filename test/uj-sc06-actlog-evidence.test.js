'use strict';
// ============================================================================
// إثبات سلوك — UJ-SC-06 (بند ٤١) سجل النشاط الموحد
//
// البند معناه: الحدث بيتسجل وقت ما يحصل، ويتعرض في السجل الموحد.
// مش «الصفحة بتفتح» ومش «/api/actlog بيرجع ٢٠٠».
//
// الاختبار بيعمل فعل حقيقي على النظام (حجز عربية + إلغاؤه) وبعدها يقرا السجل
// ويدوّر على الحدثين بأسمائهم وكودهم ومين عملهم.
// ============================================================================
const H = require('./_evharness').boot('actlog');
const { ok, ins, call } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const addD = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

ins('parties', { code: 'EV-S1', name: 'مورد النقل', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T9', head_plate: 'EV-T9', status: 'متاحة', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });

const admin = H.user('ev-admin', 'admin');
const admin2 = H.user('ev-admin2', 'admin');
const ops = H.user('ev-ops', 'operations');
const CA = H.sess(admin), CO = H.sess(ops), C = H.sess(admin), C2 = H.sess(admin2);
// سجل النشاط قسم مقفول افتراضيًا: المالك بيمنحه ٣٠ يوم من شاشة صلاحيات IT.
// بنعمل نفس المنحة الحقيقية هنا — من غيرها الشاشة مقفولة لأي أدمن (وده سلوك مقصود بنثبته تحت).
H.ins('admin_grants', { username: 'ev-admin', section: 'actlog', granted_by: 'owner', granted_at: Date.now(), expires_at: Date.now() + 30 * 86400000 });

(async () => {
  H.T.item = 'UJ-SC-06 (٤١)';

  // ١) قبل أي فعل: السجل متاح ولسه مفيش حدث حجز
  const before = await call('GET', '/api/actlog?act=reserve', { cookie: C });
  ok('السجل متاح للأدمن بعد منحة المالك', before.status === 200 && Array.isArray(before.json && before.json.rows), before.status);
  const beforeRows = (before.json && before.json.rows) || [];
  ok('مفيش حدث «حجز» قبل ما نحجز فعلاً', beforeRows.length === 0, beforeRows.length);

  // ٢) فعل حقيقي: حجز عربية
  const rv = await call('POST', '/api/capacity/reservations', { cookie: CA, body: { truck: 'EV-T9', route: 'القاهرة → أسيوط', from_date: addD(1), to_date: addD(2), note: 'اختبار السجل' } });
  ok('الحجز نفسه نجح (الفعل اللي المفروض يتسجل)', rv.status === 200 && rv.json && rv.json.ok === true, rv.status + ' ' + rv.body.slice(0, 160));
  const code = rv.json && rv.json.code;

  // ٣) الحدث ظهر في السجل الموحد
  const after = await call('GET', '/api/actlog?act=reserve', { cookie: C });
  const rows = (after.json && after.json.rows) || [];
  const ev = rows.find((r) => r.action === 'reserve' && r.code === 'EV-T9');
  ok('حدث «حجز» اتسجل وظهر في السجل', !!ev, JSON.stringify(rows.slice(0, 3)));
  ok('الحدث فيه مين عمله (ev-admin)', ev && ev.user === 'ev-admin', ev && ev.user);
  ok('الحدث فيه الكيان (trucks) والكود (EV-T9)', ev && ev.entity === 'trucks' && ev.code === 'EV-T9', ev && JSON.stringify({ entity: ev.entity, code: ev.code }));
  ok('الحدث فيه التفاصيل (كود الحجز والتواريخ)', ev && String(ev.detail || '').includes(String(code)), ev && String(ev.detail || '').slice(0, 120));
  ok('الحدث فيه وقت', ev && /^\d{4}-\d{2}-\d{2}/.test(String(ev.at || '')), ev && ev.at);
  ok('مصدر الحدث «تدقيق»', ev && ev.src === 'تدقيق', ev && ev.src);

  // ٤) البحث النصي على السجل بيوصله
  const q = await call('GET', '/api/actlog?q=EV-T9', { cookie: C });
  ok('البحث بالكود بيلاقي الحدث', ((q.json && q.json.rows) || []).some((r) => r.code === 'EV-T9' && r.action === 'reserve'), ((q.json && q.json.rows) || []).length);

  // ٥) فعل تاني (إلغاء الحجز) بيتسجل هو كمان
  const cx = await call('POST', '/api/capacity/reservations/' + code, { cookie: CA, body: { status: 'ملغي' } });
  ok('إلغاء الحجز نجح', cx.status === 200, cx.status);
  const aft2 = await call('GET', '/api/actlog?act=cancel_reservation', { cookie: C });
  const ev2 = ((aft2.json && aft2.json.rows) || []).find((r) => r.action === 'cancel_reservation' && r.code === 'EV-T9');
  ok('حدث «إلغاء الحجز» اتسجل كحدث منفصل', !!ev2, JSON.stringify(((aft2.json && aft2.json.rows) || []).slice(0, 2)));

  // ٦) الترتيب: الأحدث فوق
  const all = await call('GET', '/api/actlog', { cookie: C });
  const allRows = (all.json && all.json.rows) || [];
  const sorted = allRows.every((r, i) => i === 0 || String(allRows[i - 1].at) >= String(r.at));
  ok('السجل مرتب من الأحدث للأقدم', allRows.length > 1 && sorted, allRows.length);
  ok('السجل بيقول مدة الاحتفاظ (٣٦٥ يوم)', all.json && all.json.retention_days === 365, all.json && all.json.retention_days);

  // ٧) الصلاحية: السجل مش مفتوح لأي حد — قسم مقفول افتراضيًا
  const denied = await call('GET', '/api/actlog', { cookie: CO });
  ok('دور التشغيل ممنوع من سجل النشاط (٤٠٣)', denied.status === 403, denied.status);
  const noGrant = await call('GET', '/api/actlog', { cookie: C2 });
  ok('أدمن من غير منحة IT ممنوع (٤٠٣) — القسم مقفول افتراضيًا', noGrant.status === 403 && /منحة/.test(noGrant.body), noGrant.status + ' ' + noGrant.body.slice(0, 120));

  H.done('actlog');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
