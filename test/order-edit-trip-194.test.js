'use strict';
// ============================================================================
// GATES-194 (+183) — منع تعديل الطلب عند وجود رحلة غير ملغاة
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): `orderHasBlockingTrip` — أي رحلة مفتاحها مش cancelled تقفل التعديل،
// **بما فيها المسلّمة والمقفولة**. أمر main ٢٨ ديسمبر: ١٩٤ و١٨٣ يتوحّدوا على الأشدّ، ونفس الكود
// ونفس الرسالة من الموضعين. (تعديل سلوك بأمر main، مصدره ورقة GATES + رسالة main.)
//
// التشغيل: node test/order-edit-trip-194.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const block = (trips) => (G && typeof G.orderHasBlockingTrip === 'function' ? G.orderHasBlockingTrip({ code: 'OF-194' }, trips) : { ok: null, code: 'MISSING', blocked: null, message_ar: '' });
const t = (status) => [{ code: 'OP-1', status: status }];

console.log('== GATES-194: القفل ==');
ok('GATES-194 orderHasBlockingTrip موجودة ومصدَّرة', !!G && typeof G.orderHasBlockingTrip === 'function');
ok('GATES-194 مفيش رحلات ⇒ مفيش قفل', block([]).blocked === false && block([]).code === 'OK');
ok('GATES-194 كل الرحلات ملغية ⇒ مفيش قفل', block(t('ملغاة')).blocked === false);
ok('GATES-194 رحلة مسندة ⇒ مقفول ORDER_LOCKED_BY_TRIP', block(t('جاري التنفيذ')).blocked === true && block(t('جاري التنفيذ')).code === 'ORDER_LOCKED_BY_TRIP');
ok('GATES-194 رحلة شغالة ⇒ مقفول', block(t('في الطريق')).blocked === true);
ok('GATES-194 رحلة مسلّمة ⇒ مقفول (الأشدّ)', block(t('تم التسليم')).blocked === true);
ok('GATES-194 رحلة مقفولة ماليًا ⇒ مقفول (الأشدّ)', block(t('مقفلة مالياً')).blocked === true);
ok('GATES-194 حالة رحلة غير معروفة ⇒ مقفول وتسجيل', block(t('حالة مخترعة')).blocked === true);
ok('GATES-194 ملغية + مسلّمة ⇒ مقفول', block([{ status: 'ملغاة' }, { status: 'تم التسليم' }]).blocked === true);
ok('GATES-194 الرسالة بتقول ليه وإيه اللي يعمله', /رحلة قائمة/.test(block(t('جاري التنفيذ')).message_ar) && /خدمة العملاء/.test(block(t('جاري التنفيذ')).message_ar));

console.log('== GATES-194/183: موضع واحد للقاعدة في الراوت ==');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok('GATES-194 الراوت بينادي clientCanEditOrder (اللي بينادي orderHasBlockingTrip)', /clientCanEditOrder\(\{ code: cur\.code/.test(PORTAL));
ok('GATES-183 مفيش نسخة تانية من شرط «رحلة غير ملغاة» في الراوت', !/c\.R\.operations\.some\(o => o\.offer === cur\.code && o\.status !== STG\.OP_CANCELED\)/.test(PORTAL));
ok('GATES-194 الرسالة القديمة «فُتحت رحلة على هذا الطلب» اتشالت', !/فُتحت رحلة على هذا الطلب/.test(PORTAL));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
