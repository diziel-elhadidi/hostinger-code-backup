'use strict';
// ============================================================================
// GATES-188 — قاعدة الإلغاء: هل فيه رحلة مفتوحة
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): «مفتوحة» = أي رحلة مفتاحها مش cancelled ومش delivered ومش closed.
// دالة واحدة `hasOpenTrip` تُستخدم في الإلغاء وفي أي موضع بيسأل السؤال ده. أي حالة غير معروفة
// = مفتوحة (فشل مغلق). ومهم: دي **مش** نفس «فيه رحلة غير ملغاة» (١٩٤/١٨٣).
//
// التشغيل: node test/cancel-open-trip-188.test.js
// ============================================================================
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const open = (list) => (G && typeof G.hasOpenTrip === 'function' ? G.hasOpenTrip(list) : null);
const t = (status) => ({ code: 'OP-1', status: status });
const nonCancelled = (l) => (G && typeof G.hasNonCancelledTrip === 'function' ? G.hasNonCancelledTrip(l) : null);
const started = (l) => (G && typeof G.hasStartedTrip === 'function' ? G.hasStartedTrip(l) : null);

console.log('== GATES-188: المسند الواحد ==');
ok('GATES-188 hasOpenTrip موجودة ومصدَّرة', !!G && typeof G.hasOpenTrip === 'function');
ok('GATES-188 مفيش رحلات ⇒ مش مفتوحة', open([]) === false);
ok('GATES-188 كل الرحلات ملغية ⇒ مش مفتوحة', open([t('ملغاة')]) === false);
ok('GATES-188 رحلة مسندة ⇒ مفتوحة', open([t('جاري التنفيذ')]) === true);
ok('GATES-188 رحلة في الطريق ⇒ مفتوحة', open([t('في الطريق')]) === true);
ok('GATES-188 رحلة مسلّمة ⇒ مش مفتوحة', open([t('تم التسليم')]) === false);
ok('GATES-188 رحلة مقفولة ⇒ مش مفتوحة', open([t('مقفلة مالياً')]) === false);
ok('GATES-188 حالة رحلة غير معروفة ⇒ مفتوحة (فشل مغلق)', open([t('حالة مخترعة')]) === true);
ok('GATES-188 ملغية + مسلّمة ⇒ مش مفتوحة', open([t('ملغاة'), t('تم التسليم')]) === false);
ok('GATES-188 ملغية + شغالة ⇒ مفتوحة', open([t('ملغاة'), t('جاري التنفيذ')]) === true);

console.log('== GATES-188: متخلطش مع «فيه رحلة غير ملغاة» ==');
ok('GATES-188 المسلّمة: مفتوحة=لا، لكن غير ملغاة=نعم', open([t('تم التسليم')]) === false && nonCancelled([t('تم التسليم')]) === true);
ok('GATES-188 المقفولة: مفتوحة=لا، لكن غير ملغاة=نعم', open([t('مقفلة مالياً')]) === false && nonCancelled([t('مقفلة مالياً')]) === true);
ok('GATES-188 «بدأت» مسند مختلف: رحلة مسندة مش بدأت', started([t('جاري التنفيذ')]) === false && started([t('تم التحميل')]) === true);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
