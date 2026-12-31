'use strict';
// ============================================================================
// test/barrier-QUOTE-CANCEL-120-VS-15.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «مهلة إلغاء العرض على برود ١٢٠ دقيقة والافتراضي في الكود ١٥».
//   المطلوب: قيمة واحدة — الافتراضي في الكود = اللي برود ماشي عليه (١٢٠)، والإعدادات تتغلب عليه.
//   node test/barrier-QUOTE-CANCEL-120-VS-15.test.js
// ============================================================================
const B = require('./_barrier').boot('quote-cancel');
const T = require('./_barrier').harness('QUOTE-CANCEL-120-VS-15');
const Q = require('../quotes');

T.ok(Q.QUOTE_CANCEL_DEFAULT_MIN === 120, 'الافتراضي في الكود بقى ١٢٠ (زي برود)', Q.QUOTE_CANCEL_DEFAULT_MIN);
T.ok(Q.cancelMinutes() === 120, 'من غير إعدادات: cancelMinutes() = ١٢٠', Q.cancelMinutes());
B.D.setSetting('quote_cancel_minutes', 30);
T.ok(Q.cancelMinutes() === 30, 'الإعدادات بتتغلب على الافتراضي (٣٠)', Q.cancelMinutes());
B.D.setSetting('quote_cancel_minutes', 0);
T.ok(Q.cancelMinutes() === 120, 'إعداد غير صالح (٠) بيرجع للافتراضي ١٢٠ مش ١٥', Q.cancelMinutes());
B.D.setSetting('quote_cancel_minutes', 5000);
T.ok(Q.cancelMinutes() === 120, 'إعداد خارج المدى (٥٠٠٠) بيرجع للافتراضي ١٢٠', Q.cancelMinutes());
T.done();
