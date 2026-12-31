// TRIP-INCOMPLETE — قرار محمد ٣١ ديسمبر: مالك/عربية · سواق · عميل · موافقة أدمن.
// قبل الإصلاح: مفيش حارس خالص — نقلة من غير عميل ولا سواق بتتحفظ.
const H = require('./_evharness').boot('TRIP-INCOMPLETE');
const assert = require('assert');
const TC = require('../tripcomplete');

const FULL = { code: 'OP-FULL', supplier: 'SP-1', driver: 'DR-1', client: 'CL-1', approved_by: 'admin', approved_at: '2026-12-31', cargo: 'حديد', tons: 20, start_date: '2027-01-03', delivery_date: '2027-01-04', created_at: '2027-01-02' };

// ١) الأربعة موجودين ⇒ بيعدي
assert.strictEqual(TC.assertComplete(FULL, { where: 'create' }).ok, true, 'الأربعة موجودين ⇒ بيعدي');

// ٢) كل شرط ناقص لوحده ⇒ رفض بكوده
for (const [field, key] of [['client', 'client'], ['driver', 'driver'], ['supplier', 'owner'], ['approved_by', 'approval'], ['cargo', 'cargo'], ['start_date', 'dates']]) {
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

// ٦) نقلة قديمة (قبل 2026-12-31) بلا موافقة أدمن ⇒ بتعدي، ومفيش تحذير موافقة
const OLD = { code: 'OP-OLD2', supplier: 'SP-1', driver: 'DR-1', client: 'CL-1', cargo: 'حديد', tons: 20, start_date: '2026-11-20', delivery_date: '2026-11-21', created_at: '2026-11-20' };
assert.strictEqual(TC.assertComplete(OLD, { where: 'update' }).ok, true, 'نقلة قديمة بلا approved_by ⇒ بتعدي');
assert.strictEqual(TC.warnOnly(OLD), null, 'ومفيش تحذير موافقة عليها');

// ٧) ونقلة قديمة ناقصة سواق ⇒ تحذير حقيقي (ده اللي يستاهل يبان)
const OLD2 = { code: 'OP-OLD3', supplier: 'SP-1', client: 'CL-1', cargo: 'حديد', tons: 20, start_date: '2026-11-20', delivery_date: '2026-11-21', created_at: '2026-11-20' };
const w2 = TC.warnOnly(OLD2);
assert.ok(w2 && w2.missing.indexOf('driver') >= 0 && w2.missing.indexOf('approval') < 0, 'التحذير بيسمّي النقص الحقيقي بس — ' + JSON.stringify(w2 && w2.missing));

console.log('TRIP-INCOMPLETE PASS');
