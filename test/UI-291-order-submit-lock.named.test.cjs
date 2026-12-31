'use strict';
// test/UI-291-order-submit-lock.named.test.cjs — مفيش تعطيل أثناء إرسال الطلب
//   العيب: الزرار بيبعت أكتر من مرة ⇒ طلبين. المطلوب: حارس إعادة دخول + «جاري الإرسال».
//   ملاحظة: التيست بيتأكد من وجود الحارس في مسار الإرسال نفسه (تحليل نص) — مش تشغيل متصفح.
const fs = require('fs'), path = require('path');
const R = require('./_stubdb').runner();
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = app.indexOf("const _m = dzSilent(e) ? '' : tr(e.message || ''); err.textContent = _m; if (_m) toast(_m, true);");
R.ok(i > 0, 'UI-291 · لقينا مسار إرسال الطلب');
const near = app.slice(Math.max(0, i - 1200), i + 400);
R.ok(/_sendingReq/.test(near), 'UI-291 · فيه حارس إعادة دخول على مسار الإرسال');
R.ok(/if \(_sendingReq\) return;/.test(near), 'UI-291 · الدوسة التانية بتترفض');
R.ok(/toast\('جاري إرسال الطلب…'\)/.test(near), 'UI-291 · العميل بيشوف «جاري إرسال الطلب…»');
R.ok(/finally \{ _sendingReq = false; \}/.test(near), 'UI-291 · الحارس بيتفك بعد المحاولة (نجحت أو فشلت)');
R.done('UI-291-order-submit-lock');
