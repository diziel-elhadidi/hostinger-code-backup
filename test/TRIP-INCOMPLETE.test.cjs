// TRIP-INCOMPLETE — قرار محمد ٣١ ديسمبر: مالك/عربية · سواق · عميل · موافقة أدمن.
// قبل الإصلاح: مفيش حارس خالص — نقلة من غير عميل ولا سواق بتتحفظ.
const H = require('./_evharness').boot('TRIP-INCOMPLETE');
const assert = require('assert');
const TC = require('../tripcomplete');

const FULL = { code: 'OP-FULL', supplier: 'SP-1', driver: 'DR-1', client: 'CL-1', approved_by: 'admin', approved_at: '2026-12-31' };

// ١) الأربعة موجودين ⇒ بيعدي
assert.strictEqual(TC.assertComplete(FULL, { where: 'create' }).ok, true, 'الأربعة موجودين ⇒ بيعدي');

// ٢) كل شرط ناقص لوحده ⇒ رفض بكوده
for (const [field, key] of [['client', 'client'], ['driver', 'driver'], ['supplier', 'owner'], ['approved_by', 'approval']]) {
  const bad = Object.assign({}, FULL); delete bad[field];
  if (field === 'approved_by') delete bad.approved_at;
  let e = null; try { TC.assertComplete(bad, { where: 'create' }); } catch (x) { e = x; }
  assert.ok(e, 'ناقص ' + key + ' ⇒ لازم يترفض');
  assert.strictEqual(e.code, 'TRIP_INCOMPLETE', 'كود الرفض TRIP_INCOMPLETE — الفعلي ' + e.code);
  assert.strictEqual(e.status, 400, 'الرفض ٤٠٠');
  assert.ok(e.missing.indexOf(key) >= 0, 'الرفض بيسمّي الناقص: ' + key + ' — الفعلي ' + JSON.stringify(e.missing));
}

// ٣) القديم: تحذير مسجّل ومابيمنعش
const w = TC.warnOnly({ code: 'OP-OLD', supplier: 'SP-1' }, { where: 'legacy' });
assert.ok(w && w.code === 'TRIP-INCOMPLETE-MODE', 'القديم بيرجع تحذير TRIP-INCOMPLETE-MODE');
assert.ok(w.missing.indexOf('driver') >= 0 && w.missing.indexOf('client') >= 0, 'التحذير بيسمّي الناقص');
assert.strictEqual(TC.warnOnly(FULL), null, 'الكامل مالوش تحذير');

console.log('TRIP-INCOMPLETE PASS');
