'use strict';
// ============================================================================
// test/cancel-after-agreement-request.test.js (٢٨ ديسمبر ٢٠٢٦ — قرار محمد ٧:٤٧ م)
//   الإلغاء بعد «تم الاتفاق» وقبل التحرك = **طلب للتشغيل** مش إلغاء مباشر (فيه التزام مالي).
//   السلوك موجود في الكود؛ التيست ده بيثبّته على دالة القرار الحقيقية (gates.clientCanCancel)
//   اللي بوابة العميل بتستخدمها (portal.cancelRule)، وبيتحقق بالكود إن المسار بيترجم
//   القرار لـ٤٠٩ + إشعار تشغيل + سطر تدقيق. فحوص المسار النصية معلّمة **بنيوي** صريح.
//   node test/cancel-after-agreement-request.test.js
// ============================================================================
const G = require('../gates');
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

// ١) بعد الاتفاق (عرض مورد مقبول) ⇒ مراجعة، مش إلغاء
const d1 = G.clientCanCancel({ status: 'تم الاتفاق', accepted_quotes: 1 }, []);
ok(d1.ok === false, '١) بعد الاتفاق ممنوع إلغاء مباشر', JSON.stringify(d1));
ok(d1.code === 'AGREEMENT_REVIEW', '١) السبب AGREEMENT_REVIEW', d1.code);
ok(d1.cancel_requested === true, '١) القرار بيقول «طلب إلغاء» للتشغيل', d1.cancel_requested);
ok(!!d1.message_ar && !!d1.message_en, '١) ورسالة بالعربي والإنجليزي', d1.message_ar);

// ٢) «تم الاتفاق» معلَّم كاتفاق حتى من غير عرض مقبول
const d2 = G.clientCanCancel({ status: 'تم الاتفاق', agreed: true }, []);
ok(d2.ok === false && d2.code === 'AGREEMENT_REVIEW' && d2.cancel_requested === true, '٢) agreed=true كمان مراجعة', JSON.stringify(d2));

// ٣) قبل الاتفاق وداخل النافذة ⇒ إلغاء عادي
const d3 = G.clientCanCancel({ status: 'جديد', accepted_quotes: 0 }, []);
ok(d3.ok === true && d3.code === 'OK', '٣) قبل الاتفاق ⇒ مسموح', JSON.stringify(d3));

// ٤) رحلة بدأت ⇒ منع مباشر (مش طلب إلغاء)
const d4 = G.clientCanCancel({ status: 'تم الاتفاق', accepted_quotes: 1 }, [{ status: 'في الطريق' }]);
ok(d4.ok === false && d4.code === 'TRIP_STARTED', '٤) رحلة بدأت ⇒ TRIP_STARTED', JSON.stringify(d4));
ok(!d4.cancel_requested, '٤) ومش طلب إلغاء — منع', d4.cancel_requested);

// ٥) حالة ملغاة/مقفولة ⇒ مش قابلة للإلغاء
const d5 = G.clientCanCancel({ status: 'ملغي' }, []);
ok(d5.ok === false && d5.code === 'ALREADY_CLOSED', '٥) ملغي ⇒ ALREADY_CLOSED', JSON.stringify(d5));

// بنيوي (مش دليل سلوك): بوابة العميل بتحوّل AGREEMENT_REVIEW لـ٤٠٩ + إشعار + تدقيق
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/client_cancel_after_agreement/.test(P), 'بنيوي: المسار بيسجل المحاولة في التدقيق', 'audit');
ok(/'cancelreq-' \+ f\.code/.test(P), 'بنيوي: بيبعت إشعار للتشغيل بتاج cancelreq', 'notify');
ok(P.indexOf('cancel_requested: true }), true;') > -1, 'بنيوي: بيرد ٤٠٩ مع cancel_requested', '409');
ok(/M\.MANAGERS, 'operations', 'sales'/.test(P), 'بنيوي: الإشعار رايح للإدارة والتشغيل والمبيعات', 'recipients');

console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
process.exit(fails ? 1 : 0);
