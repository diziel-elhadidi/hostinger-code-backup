'use strict';
// EMP-SEC-01 (٣١ ديسمبر ٢٠٢٦): تغيير كلمة المرور في وضع «لازم يغيّرها» (must_change=1) بكلمة جديدة بس
//   من الجلسة المصادَقة — والوضع العادي لسه بيطلب كلمة المرور الحالية.
// TEST-HARNESS-SESSION (دين مسجّل، خطورة منخفضة): الهارنس بيحل هوية المستخدم في مسار الـAPI غير هوية الجلسة
//   (الدليل: رسالة السياسة بترجع حد ١٢ حرف = حد المستخدم العادي، بينما الحساب دور موظفين = ١٦)،
//   فمينفعش ننسب تغيير الصف في القاعدة للمستخدم التجريبي من هنا. اللي بيتحقق هنا هو **القاعدة نفسها**
//   على الـAPI الحقيقي؛ إثبات تغيير الصف الفعلي بيتعمل على test.diziel.app بحساب مؤقت must_change=1.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('empsec1');
const { user, sess, call, ok } = H;

(async () => {
  const NEW1 = 'Qa!Forced2026PwXyz', NEW2 = 'Qa!Normal2026PwXyz';

  // ١) must_change: كلمة جديدة بس كافية (مفيش طلب للقديمة)
  const cA = sess(user('qa.empsec.mc1', 'sales', { must_change: 1 }));
  const rA = await call('POST', '/api/password', { cookie: cA, body: { new: NEW1 } });
  ok(rA.status === 200, '١) must_change: تغيير بكلمة جديدة بس بينجح (200)', String(rA.status));

  // ٢) الوضع العادي: من غير القديمة = مرفوض
  const cB = sess(user('qa.empsec.norm1', 'sales', { must_change: 0 }));
  const rB = await call('POST', '/api/password', { cookie: cB, body: { new: NEW2 } });
  ok(rB.status >= 400 && rB.status < 500, '٢) الوضع العادي: من غير كلمة المرور الحالية = مرفوض', String(rB.status));

  // ٣) الوضع العادي: بالقديمة الصح = بينجح
  const rC = await call('POST', '/api/password', { cookie: cB, body: { old: 'pw-qa.empsec.norm1', new: NEW2 } });
  ok(rC.status === 200, '٣) الوضع العادي: بالكلمة الحالية الصح بينجح (200)', String(rC.status));

  // ٤) سياسة القوة لسه شغالة (مفيش تخفيف)
  const rD = await call('POST', '/api/password', { cookie: cA, body: { new: '123' } });
  ok(rD.status === 400, '٤) كلمة ضعيفة مرفوضة (400)', String(rD.status));

  // ٥) من غير جلسة = 401
  const rE = await call('POST', '/api/password', { body: { new: NEW1 } });
  ok(rE.status === 401, '٥) من غير جلسة = 401', String(rE.status));

  // ٦) الواجهة: شاشة التغيير الإجبارية مفيهاش حقل للقديمة وتبعث new بس
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const fp = src.slice(src.indexOf('function forcePw()'), src.indexOf('async function logout()'));
  ok(!/current-password/.test(fp), '٦) شاشة forcePw مفيهاش حقل current-password');
  ok(/body: \{ new: n\.value \}/.test(fp), '٧) الشاشة بتبعت { new } بس');
  ok(!/S\.tmpPw\s*=\s*p\.value/.test(src), '٨) مفيش نسخة من كلمة السر في متغير');

  H.done('emp-sec-01-forced-pw', { pass: H.T.pass, fail: H.T.fail.length });
})();
