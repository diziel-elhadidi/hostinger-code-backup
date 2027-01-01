'use strict';
// ============================================================================
// test/barrier-QUOTE-CANCEL-120-VS-15.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦، عُدّل بعد rebase على da44491f)
//   العيب الأصلي: «مهلة إلغاء العرض على برود ١٢٠ دقيقة والافتراضي في الكود ١٥» — رقمين لنفس الشيء.
//   اللي برود ماشي عليه (da44491f): الافتراضي في الكود ١٥ (قرار محمد ٢٢ ديسمبر، تصحيح تراجع ٢٨ ديسمبر)،
//   والـ١٢٠ جاي من إعداد `quote_cancel_minutes`. فالشرط اللي بيتحرس هنا: مصدر واحد للرقم —
//   cancelMinutes() هي اللي بتحكم، والإعدادات الصالحة بتتغلب، والـ٠/الفاضي/الخارج عن المدى ⇒ ١٥ مش ١٢٠.
//   node test/barrier-QUOTE-CANCEL-120-VS-15.test.js
// ============================================================================
const B = require('./_barrier').boot('quote-cancel');
const T = require('./_barrier').harness('QUOTE-CANCEL-120-VS-15');
const Q = require('../quotes');

// (١) اللي برود بيشتغل عليه فعليًا: الإعداد ١٢٠ ⇒ ١٢٠
B.D.setSetting('quote_cancel_minutes', 120);
T.ok(Q.cancelMinutes() === 120, 'إعداد برود (١٢٠) بيمشي زي ما هو', Q.cancelMinutes());

// (٢) من غير إعداد: الافتراضي في الكود ١٥ (مش ١٢٠)
B.D.setSetting('quote_cancel_minutes', '');
T.ok(Q.cancelMinutes() === 15, 'من غير إعداد: cancelMinutes() = ١٥ (افتراضي الكود)', Q.cancelMinutes());

// (٣) إعداد صالح تاني بيتغلب
B.D.setSetting('quote_cancel_minutes', 30);
T.ok(Q.cancelMinutes() === 30, 'الإعدادات بتتغلب على الافتراضي (٣٠)', Q.cancelMinutes());

// (٤) ٠ مش «مهلة صفر» — بيرجع للافتراضي ١٥
B.D.setSetting('quote_cancel_minutes', 0);
T.ok(Q.cancelMinutes() === 15, 'إعداد ٠ ⇒ ١٥ (مش صفر ومش ١٢٠)', Q.cancelMinutes());

// (٥) خارج المدى
B.D.setSetting('quote_cancel_minutes', 5000);
T.ok(Q.cancelMinutes() === 15, 'إعداد خارج المدى (٥٠٠٠) ⇒ ١٥', Q.cancelMinutes());

// (٦) الرقم اللي بيتعرض للعميل/المورد هو نفسه اللي بيحدد cancel_until — نفس الدالة، مفيش رقم تاني
const src = require('node:fs').readFileSync(require.resolve('../quotes'), 'utf8');
const hits = (src.match(/quote_cancel_minutes/g) || []).length;
T.ok(hits === 1, 'قراءة الإعداد في مكان واحد بس (مصدر واحد للرقم)', hits);
T.done();
