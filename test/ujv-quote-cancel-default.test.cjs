// UJ-QUOTE-CANCEL-DEFAULT — قرار محمد ٢٢ ديسمبر (تراجع مرصود ٢٨ ديسمبر): مهلة إلغاء العرض **١٥ دقيقة** افتراضيًا.
//   القيمة ٠ في الإعدادات معناها «صفر مهلة» = الإلغاء مقفول فورًا — مش القرار. ٠/فاضي/خارج المدى ⇒ ١٥.
const H = require('./_evharness').boot('ujv-quote-cancel-default');
const D = H.D, Q = require('../quotes'), assert = require('assert');
D.setSetting('quote_cancel_minutes', 0); D.bump();
assert.strictEqual(Q.cancelMinutes(), 15, 'صفر في الإعدادات ⇒ ١٥ دقيقة — الفعلي ' + Q.cancelMinutes());
D.setSetting('quote_cancel_minutes', 30); D.bump();
assert.strictEqual(Q.cancelMinutes(), 30, 'قيمة صريحة ٣٠ ⇒ ٣٠ — الفعلي ' + Q.cancelMinutes());
D.setSetting('quote_cancel_minutes', 9999); D.bump();
assert.strictEqual(Q.cancelMinutes(), 15, 'خارج المدى ⇒ ١٥ — الفعلي ' + Q.cancelMinutes());
D.setSetting('quote_cancel_minutes', ''); D.bump();
assert.strictEqual(Q.cancelMinutes(), 15, 'فاضي ⇒ ١٥ — الفعلي ' + Q.cancelMinutes());
console.log('UJ-QUOTE-CANCEL-DEFAULT PASS ' + JSON.stringify({ zero: 15, explicit30: 30, out_of_range: 15, empty: 15 }));
H.done(null, { pass: 4 });
