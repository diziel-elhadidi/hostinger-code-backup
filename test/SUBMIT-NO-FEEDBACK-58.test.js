'use strict';
// ============================================================================
// SUBMIT-NO-FEEDBACK-58 (١ يناير ٢٠٢٧) — من التحقق: مفيش تأكيد بعد ٢٠٠، فالعميل يدوس مرتين
//   ويعمل طلبين. الحكم: حارس إرسال واحد (الضغطة التانية بتتجاهل)، والزرار بيتقفل أثناء الإرسال،
//   والتأكيد بيوصل بكود الطلب.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ١) الحارس موجود وبيمنع الضغطة التانية
ok(/let _sending = false;/.test(SRC), '١) فيه حارس إرسال');
const sendHead = (SRC.match(/const send = async \(\) => \{\n\s+if \(_sending\) return;/) || [])[0];
ok(!!sendHead, '٢) send بترجع فورًا لو فيه إرسال شغال (ضغطة تانية = مفيش طلب تاني)', sendHead);

// ٣) بيتقفل قبل النداء وبيتفتح في النجاح والفشل
const lockAt = SRC.indexOf('_sending = true;');
const postAt = SRC.indexOf("api('portal/requests', { method: 'POST', body: b })");
ok(lockAt > 0 && postAt > lockAt, '٣) القفل بيتحط قبل النداء مش بعده', { lockAt, postAt });
const afterSuccess = SRC.indexOf('_sending = false;', postAt);
ok(afterSuccess > postAt, '٤) بيتفتح في مسار النجاح');
ok(/_sending = false; try \{ const _sb2/.test(SRC), '٥) وبيتفتح في مسار الفشل كمان (مش يقفل للأبد)');

// ٦) الزرار بيتقفل ويتكتب عليه
ok(/if \(_sb\) \{ _sb\.disabled = true; _sb\.textContent = tr\('جاري الإرسال…'\)/.test(SRC), '٦) الزرار بيتقفل ومكتوب عليه «جاري الإرسال…»');
ok(/if \(_sb2\) \{ _sb2\.disabled = false; _sb2\.textContent = tr\('ابدأ الطلب'\)/.test(SRC), '٧) ويرجع لحالته بعد الفشل');

// ٨) التأكيد فيه الكود
ok(/toast\(_code \?/.test(SRC) && /تم إرسال الطلب — رقم طلبك/.test(SRC), '٨) التأكيد بيعرض رقم الطلب');

// ٩) التحكم السلبي: النسخة اللي قبل الإصلاح (من غير الحارس)
ok(!/const send = async \(\) => \{\n\s+clearMissMarks\(\);/.test(SRC), '٩) القديم (send من غير حارس) مابقاش موجود');

console.log('\nSUBMIT-NO-FEEDBACK-58: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
