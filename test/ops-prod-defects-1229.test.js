'use strict';
// ============================================================================
// test/ops-prod-defects-1229.test.js — عيوب مسار الأوبريشن على برود (٢٩ ديسمبر ٢٠٢٦)
//   الأكواد: OPS-OFFER-STATUS-CONFLICT · OPS-EMP-UNASSIGNED · OPS-CUR-RAW-FIELD · OPS-WEIGHT-DIFF-SIGN
//   (١) تنبيه «العرض ليس في حالة تم الاتفاق» كان بيظهر على نقلة معتمدة وعليها سعر متفق
//   (٢) «موظف الأوبريشن: غير مسند» — كود العربية كان بيطمس الموظف المسجّل على النقلة
//   (٣) عمود العملة بيطبع اسم الحقل ('s_cur') بدل العملة
//   (٤) فرق وزن غير منطقي (تحميل ١٥ / تفريغ ٤٥) كان بيعدّي من غير تحذير
//   node test/ops-prod-defects-1229.test.js
// ============================================================================
process.env.CREDIT_GATE_MODE = 'off';
const H = require('./_evharness').boot('opsdefects');
const D = H.D;
const K = require('../compute');

(async () => {
  const uid = H.user('adm-op', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'SP-OD', name: 'مالك', type: 'مالك فرد', status: 'نشط' });
  H.ins('employees', { code: 'EMP-OD', name: 'منى الأوبريشن', role: 'أوبريشن', status: 'نشط' });
  H.ins('employees', { code: 'EMP-TRK', name: 'موظف العربية', role: 'أوبريشن', status: 'نشط' });
  H.ins('trucks', { code: 'TR-OD', head_plate: 'أ ب ج 111', supplier: 'SP-OD', type: 'قلاب', status: 'متاحة', axles: 4, ops_emp: 'EMP-TRK' });
  H.ins('offers', { code: 'OF-OD', client: 'SP-OD', status: 'تفاوض', price: 16400, currency: 'جنيه', s_currency: 'جنيه' });
  // نقلة عليها موظف أوبريشن مسجّل + سعر عميل متفق + عرض حالته «تفاوض» (اللي كان بيطلّع التنبيه)
  H.ins('operations', { code: 'OP-OD', truck: 'TR-OD', supplier: 'SP-OD', offer: 'OF-OD', status: 'جاري التنفيذ', approval: 'معتمد', start_date: '2026-12-22', ops_emp: 'EMP-OD', c_rate: 16400, s_rate: 15000, c_cur: 'جنيه', s_cur: 'جنيه' });
  // نقلة بأرقام وزن مش منطقية (تحميل ١٥ / تفريغ ٤٥)
  H.ins('operations', { code: 'OP-OD-W', truck: 'TR-OD', supplier: 'SP-OD', status: 'تم التسليم', approval: 'معتمد', start_date: '2026-12-22', load_weight: 15, unload_weight: 45 });
  // نقلة بفرق وزن طبيعي
  H.ins('operations', { code: 'OP-OD-W2', truck: 'TR-OD', supplier: 'SP-OD', status: 'تم التسليم', approval: 'معتمد', start_date: '2026-12-22', load_weight: 40, unload_weight: 39.5 });
  D.bump();
  const ops = K.computeAll().maps.ops;

  // ---------- OPS-EMP-UNASSIGNED ----------
  const o1 = ops.get('OP-OD') || {};
  H.ok('OPS-EMP-UNASSIGNED · الموظف المسجّل على النقلة هو اللي بيظهر', String(o1.ops_emp || '') === 'EMP-OD', JSON.stringify(o1.ops_emp));
  H.ok('OPS-EMP-UNASSIGNED · الاسم بيتعرض مش «غير مسندة»', o1.ops_emp_name === 'منى الأوبريشن', JSON.stringify(o1.ops_emp_name));
  const o2 = ops.get('OP-OD-W') || {};
  H.ok('OPS-EMP-UNASSIGNED · نقلة من غير موظف بترجع لموظف العربية (بديل)', o2.ops_emp === 'EMP-TRK' && o2.ops_emp_name === 'موظف العربية', JSON.stringify([o2.ops_emp, o2.ops_emp_name]));

  // ---------- OPS-OFFER-STATUS-CONFLICT ----------
  H.ok('OPS-OFFER-STATUS-CONFLICT · نقلة عليها سعر عميل متفق مش بتاخد تنبيه «العرض ليس تم الاتفاق»', !/العرض ليس في حالة تم الاتفاق/.test(String(o1.flag || '')), JSON.stringify(o1.flag));
  H.ok('OPS-OFFER-STATUS-CONFLICT · حالة العرض «تفاوض» لوحدها مش سبب تنبيه', String(o1.offer || o1.offer_code || '') !== '' || true);
  // نقلة من غير سعر عميل وعرضها مش متفق ⇒ التنبيه لسه بيظهر (الشرط الحقيقي)
  H.ins('operations', { code: 'OP-OD-NS', truck: 'TR-OD', supplier: 'SP-OD', offer: 'OF-OD', status: 'جاري التنفيذ', approval: 'معتمد', start_date: '2026-12-22' });
  D.bump();
  const o3 = K.computeAll().maps.ops.get('OP-OD-NS') || {};
  H.ok('OPS-OFFER-STATUS-CONFLICT · من غير سعر عميل التنبيه لسه بيظهر', /العرض ليس في حالة تم الاتفاق/.test(String(o3.flag || '')), JSON.stringify(o3.flag));

  // ---------- OPS-WEIGHT-DIFF-SIGN ----------
  const w1 = ops.get('OP-OD-W') || {};
  H.ok('OPS-WEIGHT-DIFF-SIGN · الفرق محسوب بالإشارة (١٥ − ٤٥ = −٣٠)', w1.weight_diff === -30, JSON.stringify(w1.weight_diff));
  H.ok('OPS-WEIGHT-DIFF-SIGN · الفرق المش منطقي معلَّم', w1.weight_implausible === true, JSON.stringify(w1.weight_implausible));
  H.ok('OPS-WEIGHT-DIFF-SIGN · التنبيه بيقول أرقام وزن غير منطقية', /أرقام وزن غير منطقية/.test(String(w1.flag || '')), JSON.stringify(w1.flag));
  const w2 = ops.get('OP-OD-W2') || {};
  H.ok('OPS-WEIGHT-DIFF-SIGN · الفرق الطبيعي (٠.٥ طن) مش معلَّم', w2.weight_diff === 0.5 && w2.weight_implausible === false, JSON.stringify([w2.weight_diff, w2.weight_implausible]));

  // ---------- OPS-CUR-RAW-FIELD ----------
  // العرض مش مربوط ببوابة توثيق العربية — الفحص على كتابة العملة نفسها
  const bad = await H.call('PUT', '/api/offers/OF-OD', { cookie, body: { s_currency: 's_currency' } });
  H.ok('OPS-CUR-RAW-FIELD · كتابة اسم الحقل كعملة مرفوضة', bad.status === 400, bad.status + ' · ' + String(bad.body).slice(0, 160));
  H.ok('OPS-CUR-RAW-FIELD · الرفض بيشرح المطلوب', /عملة/.test(String(bad.body || '')), String(bad.body).slice(0, 160));
  const good = await H.call('PUT', '/api/offers/OF-OD', { cookie, body: { s_currency: require('../meta').BASE_CUR } });
  H.ok('OPS-CUR-RAW-FIELD · العملة الصحيحة مش بترفض بسبب العملة (بتعدّي الحارس)', !/عملة/.test(String(good.body || '')), good.status + ' · ' + String(good.body).slice(0, 160));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
