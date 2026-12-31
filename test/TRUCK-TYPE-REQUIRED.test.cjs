// TRUCK-TYPE-REQUIRED — قرار محمد ٣١ ديسمبر: «مفيش نوع اسمه فاضي».
// النوع إجباري عند التسجيل (عربية ومقطورة) · القديم تحذير مسجّل · نوع مش في القايمة مرفوض.
const H = require('./_evharness').boot('TRUCK-TYPE-REQUIRED');
const assert = require('assert');
const TT = require('../trucktype');

// ١) جديد بلا نوع ⇒ مرفوض بكود TRUCK_TYPE_REQUIRED
let e = null; try { TT.assertRequired('', '2027-01-05'); } catch (x) { e = x; }
assert.ok(e, 'جديد بلا نوع ⇒ لازم يترفض');
assert.strictEqual(e.code, 'TRUCK_TYPE_REQUIRED', 'الكود TRUCK_TYPE_REQUIRED — الفعلي ' + e.code);
assert.strictEqual(e.status, 400, 'الرفض ٤٠٠');

// ٢) جديد بنوع معروف ⇒ بيعدي
const ok = TT.assertRequired('تريلا', '2027-01-05');
assert.ok(ok && ok.ok, 'نوع معروف ⇒ بيعدي');

// ٣) نوع مش في القايمة ⇒ مرفوض (ده نص غلط مش نقص).
// ملاحظة: «قلاب» حاليًا **موجود** في typecode.js كقيمة معروفة — قرار محمد بيقول مش من قايمة
// العربية، وده تعارض مفتوح محتاج قراره (شيله بيأثر على سجلات موجودة).
let e2 = null; try { TT.assertRequired('نوع-وهمي-xyz', '2027-01-05'); } catch (x) { e2 = x; }
assert.ok(e2 && e2.code === 'TRUCK_TYPE_INVALID', 'نوع مش في القايمة ⇒ TRUCK_TYPE_INVALID — الفعلي ' + (e2 && e2.code));

// ٤) قديم بلا نوع ⇒ تحذير مسجّل مش رفض
const old = TT.checkRequired('', '2026-11-20');
assert.ok(old.legacy === true && old.ok === true, 'قديم بلا نوع ⇒ بيعدي بتحذير — ' + JSON.stringify(old.why));

console.log('TRUCK-TYPE-REQUIRED PASS');
