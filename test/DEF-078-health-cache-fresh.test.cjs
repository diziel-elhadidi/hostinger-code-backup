'use strict';
// ============================================================================
// test/DEF-078-health-cache-fresh.test.cjs — DEF-078 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة خطير): كاش ١٥ ثانية في health.js — قراءة تانية بعد ~١.٣ ثانية
//   رجّعت نفس الحالة القديمة ⇒ /api/health مش فريش، وأي تحقق نشر بيقرا حالة قديمة.
//   الفحص: سيرفر حقيقي + قاعدة حقيقية. بنقرا الحالة، بنغيّر حالة فعلية (صف نقلة جديد)،
//   ونتأكد إن النداء العادي بيرجّع الكاش (وده مقصود) لكن ?fresh=1 بيرجّع الحالة الجديدة
//   فورًا — يعني فيه مسار قراءة فريش شغال ومحدود.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-078-health-cache-fresh.test.cjs
// ============================================================================
const H = require('./_evharness').boot('def078');

const opsOf = (j) => {
  try {
    const c = j && j.checks;
    if (!c) return null;
    const cand = [c.db, c.ops].filter(Boolean);
    for (const x of cand) { if (x.ops != null) return Number(x.ops); if (x.count != null) return Number(x.count); }
    return null;
  } catch (e) { return null; }
};

(async () => {
  const admin = H.user('qa.admin078', 'admin');
  const ck = H.sess(admin);

  const r1 = await H.call('GET', '/api/health', { cookie: ck });
  H.ok(r1.status === 200, '١) /api/health بيرد ٢٠٠', r1.status);
  const ops1 = opsOf(r1.json);
  H.ok(ops1 !== null, '٢) الرد فيه عدّاد العمليات (ops) للموظف', JSON.stringify(r1.json && r1.json.checks && Object.keys(r1.json.checks || {})).slice(0, 120));

  // تغيير حالة حقيقية: صف نقلة جديد (مش تجريبي)
  let insErr = '';
  try { H.ins('operations', { code: 'OP-HEALTH078', client: 'CD-H078', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', date: new Date().toISOString().slice(0, 10) }); } catch (e) { insErr = String(e && e.message); }
  H.ok(!insErr, '٣) اتزرع صف نقلة حقيقي لتغيير الحالة', insErr);

  const r2 = await H.call('GET', '/api/health', { cookie: ck });
  H.ok(r2.status === 200, '٤) النداء العادي التاني بيرد ٢٠٠', r2.status);
  H.ok(String((r2.json || {}).ts) === String((r1.json || {}).ts), '٥) النداء العادي في نافذة الكاش بيرجّع نفس اللقطة (الكاش مقصود)', String((r2.json || {}).ts));

  const r3 = await H.call('GET', '/api/health?fresh=1', { cookie: ck });
  const ops3 = opsOf(r3.json);
  H.ok(r3.status === 200, '٦) ?fresh=1 بيرد ٢٠٠', r3.status);
  H.ok(String((r3.json || {}).ts) !== String((r1.json || {}).ts), '٧) ?fresh=1 بيرجّع لقطة جديدة مش الكاش', String((r3.json || {}).ts));
  H.ok(ops3 === (ops1 + 1), '٨) ?fresh=1 بيقرا الحالة الحقيقية بعد التغيير (ops +1)', JSON.stringify([ops1, ops3]));
  H.ok(Number((r3.json || {}).cache_age_ms) < 2000, '٩) عمر الكاش في الرد الفريش صغير (فريش فعلًا)', (r3.json || {}).cache_age_ms);

  // ١٠) القراءة الفريشة مش بتكشف تفاصيل لغير الموظفين
  const r4 = await H.call('GET', '/api/health?fresh=1');
  H.ok(r4.status === 200 && !(r4.json && r4.json.checks), '١٠) الزائر بياخد الحالة بس من غير تفاصيل (نفس قاعدة full/staff)', JSON.stringify(Object.keys((r4.json || {}))).slice(0, 120));

  H.done();
})();
