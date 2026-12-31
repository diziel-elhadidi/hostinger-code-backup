'use strict';
// test/ui-144-login-by-code.test.js — UI-144: «دخول بكود» على الإيميل من شاشة الدخول.
//   الفحص سلوكي على المسار الحقيقي: إرسال الكود بيرد رد عام (مفيش كشف إذا البريد مسجّل)،
//   والتحقق بكود غلط بيترفض، ومن غير بريد صحيح بيترفض. + الربط في شاشة الدخول.
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('UI-144');
const H = require('./_evharness').boot('ui144-login-code');

(async () => {
  await H.call('GET', '/api/meta');   // تسخين

  let send = await H.call('POST', '/api/auth/otp/send', { body: { email: 'nobody@example.com' } });
  if (!send.status) send = await H.call('POST', '/api/auth/otp/send', { body: { email: 'nobody@example.com' } });
  N.ok(send.status === 200 && send.json && send.json.ok === true, 'إرسال كود لبريد مش مسجّل بيرد ٢٠٠ من غير كشف', send.status + ' ' + send.body.slice(0, 160));
  N.ok(send.json && !/مش مسجل|غير مسجل|not registered/i.test(send.body), 'الرد مابيقولش إن البريد مش مسجّل (مفيش تعداد حسابات)', send.body.slice(0, 160));
  N.ok(send.json && Number(send.json.ttl_seconds) === 300, 'مدة الكود ٥ دقايق زي ما السيرفر بيقول', send.json && send.json.ttl_seconds);

  const badMail = await H.call('POST', '/api/auth/otp/send', { body: { email: 'مش بريد' } });
  N.ok(badMail.status === 400, 'بريد غير صحيح بيترفض', badMail.status + ' ' + badMail.body.slice(0, 120));

  const badCode = await H.call('POST', '/api/auth/otp/verify', { body: { email: 'nobody@example.com', code: '000000' } });
  N.ok(badCode.status === 401 || badCode.status === 400, 'كود غلط بيترفض', badCode.status + ' ' + badCode.body.slice(0, 160));
  N.ok(badCode.status !== 500, 'التحقق بكود غلط مابيكسرش السيرفر', badCode.status);

  // الربط في شاشة الدخول
  const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  N.ok(/async function loginByEmailCode\(\)/.test(A), 'دالة الدخول بكود موجودة في شاشة الدخول');
  N.ok(/api\('auth\/otp\/send', \{ method: 'POST', body: \{ email: em \} \}\)/.test(A), 'بتبعت الكود على نفس مسار السيرفر auth/otp/send');
  N.ok(/api\('auth\/otp\/verify', \{ method: 'POST', body: \{ email: em, code:/.test(A), 'وبتتحقق على auth/otp/verify بنفس البريد والكود');
  // ٣١ ديسمبر ٢٠٢٦: القرار اتغيّر بعد كده — app.js:818 «GOOGLE-INSTEAD-OF-EMAILCODE (قرار محمد ٢٩ ديسمبر ٢٠٢٦):
  //   الدخول بكود على الإيميل اتشال من شاشة الدخول ومكانه زرار الدخول بجوجل». فالفحص بقى بيتحقق من
  //   القرار الحالي (جوجل مكانه) مش من زرار اتشال بأمر المالك.
  N.ok(/GOOGLE-INSTEAD-OF-EMAILCODE/.test(A) && /id: 'google-btn'/.test(A), 'شاشة الدخول فيها زرار جوجل (قرار ٢٩/١٢ بدل الدخول بكود)');
  N.ok(!/onclick: \(\) => loginByEmailCode\(\)/.test(A), 'ومفيش زرار «دخول بكود» مركّب على الشاشة (اتشال بقرار المالك)');
  N.ok(/await boot\(\)/.test(A.slice(A.indexOf('async function loginByEmailCode'), A.indexOf('async function loginByEmailCode') + 1600)), 'بعد نجاح الكود بيعيد تحميل الجلسة (نفس مسار الدخول العادي)');
  N.done();
})();
