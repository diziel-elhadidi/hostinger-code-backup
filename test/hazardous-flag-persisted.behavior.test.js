'use strict';
// ============================================================================
// test/hazardous-flag-persisted.behavior.test.js — HAZARDOUS-FLAG-PERSISTED
//   إقرار المواد الخطرة كان بيتبعت في جسم الطلب ومش بيتحفظ في عمود ⇒ الحارس في
//   server.js كان بيقراه من الجسم بس، وأي حفظ تاني بيمسحه (العرض بيرجع «مش خطرة»).
//   الإصلاح: عمود offers.hazardous (migrate في db.js) والحارس بيقرا من القاعدة.
//   الفحص عبر الراوت: PUT /api/offers/<code> على عرض مُعلن خطرة.
// ============================================================================
const H = require('./_evharness').boot('hazp');
const D = H.D;
const ADM = H.user('hazp_admin', 'admin');
const cookie = H.sess(ADM);

H.ins('parties', { code: 'CL-HP', type: 'عميل مباشر', name: 'عميل خطرة', status: 'نشط', approval: 'معتمد', credit_days: 0 });
H.ins('offers', { code: 'OF-HP', client: 'CL-HP', status: 'جديد', approval: 'معتمد', hazardous: 'نعم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'مواد كيميائية', date: '2026-12-22', created_at: D.now() });
H.ins('offers', { code: 'OF-HP-OK', client: 'CL-HP', status: 'جديد', approval: 'معتمد', hazardous: 'نعم', permit_cargo_auth: 'نعم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'مواد كيميائية', date: '2026-12-22', created_at: D.now() });
H.ins('offers', { code: 'OF-HP-SAFE', client: 'CL-HP', status: 'جديد', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', date: '2026-12-22', created_at: D.now() });
D.bump();
const hazOf = (c) => { try { const r = D.db.prepare('SELECT hazardous FROM offers WHERE code=?').get(c) || {}; return r.hazardous == null ? null : String(r.hazardous); } catch (e) { return null; } };   // العمود مش موجود على الأب
const stOf = (c) => (D.db.prepare('SELECT status FROM offers WHERE code=?').get(c) || {}).status;

(async () => {
  H.ok(hazOf('OF-HP') === 'نعم', '١) إقرار الخطورة محفوظ في القاعدة (عمود hazardous)', hazOf('OF-HP'));

  // إقرار محفوظ + محاولة تسعير من غير تصريح ⇒ مرفوض
  const r1 = await H.call('PUT', '/api/offers/OF-HP', { cookie, body: { status: 'قيد التسعير' } });
  H.ok(r1 && r1.status === 400, '٢) ★ عرض مُعلن خطرة من غير تصريح ⇒ الحفظ مرفوض (٤٠٠)', [r1 && r1.status, (r1 && r1.json && r1.json.error) || '']);
  H.ok(stOf('OF-HP') === 'جديد', '٣) الحالة فضلت «جديد»', stOf('OF-HP'));

  // الإقرار بيفضل بعد محاولة حفظ تانية (مش بيتمسح)
  await H.call('PUT', '/api/offers/OF-HP', { cookie, body: { notes: 'ملاحظة' } });
  H.ok(hazOf('OF-HP') === 'نعم', '٤) ★ الإقرار فضل محفوظ بعد حفظ تاني', hazOf('OF-HP'));
  const r2 = await H.call('PUT', '/api/offers/OF-HP', { cookie, body: { status: 'قيد التسعير' } });
  H.ok(r2 && r2.status === 400, '٥) ★ ومحاولة التسعير لسه مرفوضة بعد الحفظ التاني', [r2 && r2.status]);

  // بتصريح ⇒ يعدي
  const r3 = await H.call('PUT', '/api/offers/OF-HP-OK', { cookie, body: { status: 'قيد التسعير' } });
  H.ok(r3 && r3.status === 200 && stOf('OF-HP-OK') === 'قيد التسعير', '٦) خطرة + تصريح ⇒ التسعير مسموح', [r3 && r3.status, stOf('OF-HP-OK')]);

  // تحكّم: مش خطرة ⇒ يعدي
  const r4 = await H.call('PUT', '/api/offers/OF-HP-SAFE', { cookie, body: { status: 'قيد التسعير' } });
  H.ok(r4 && r4.status === 200 && stOf('OF-HP-SAFE') === 'قيد التسعير', '٧) عرض عادي ⇒ يعدي', [r4 && r4.status, stOf('OF-HP-SAFE')]);

  H.done('HAZARDOUS-FLAG-PERSISTED');
})();
