'use strict';
// test/ui-144-passkey-receiver.test.js — UI-144: البصمة (passkey) وبيانات المستلم — فحص على المسار الحقيقي.
//   (١) البصمة: التسجيل بيتطلب جلسة (مش مفتوح للكل)، والدخول العام بيرد رد منظّم مش ٥٠٠، وتقرير أخطاء المتصفح شغال.
//   (٢) بيانات المستلم: بترجع على الطلب للعميل، وبتتعدل بعد التسعير في حدود الحقول الآمنة بس.
//
// ملاحظة قياس (موثّقة في g3a-PORTAL-REQUEST-ROUTE): الهارنس مش بيشوف صف اتعمل عبر POST في نفس العملية
// (اتصال قاعدة مختلف)، فبنزرع الطلب بإدخال مباشر وبنقيس القراءة والتعديل عبر الـAPI — ده اللي الشاشة بتعمله.
const N = require('./_named')('UI-144');
const H = require('./_evharness').boot('ui144-passkey-receiver');

(async () => {
  H.ins('parties', { code: 'CL-PK', name: 'عميل بصمة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('pk_client', 'portal', { party: 'CL-PK', perms: JSON.stringify({ owner: true }) }));
  await H.call('GET', '/api/portal/requests', { cookie: ck });   // تسخين

  // ---------- البصمة ----------
  const regAnon = await H.call('POST', '/api/webauthn/register-begin', { body: {} });
  N.ok(regAnon.status === 401 || regAnon.status === 403, 'تسجيل البصمة محتاج جلسة (مش مفتوح للكل)', regAnon.status + ' ' + regAnon.body.slice(0, 120));

  const reg = await H.call('POST', '/api/webauthn/register-begin', { cookie: ck, body: {} });
  N.ok(reg.status !== 500, 'تسجيل البصمة بيرد رد منظّم لحساب عميل (مش ٥٠٠)', reg.status + ' ' + reg.body.slice(0, 160));
  if (reg.status === 200) N.ok(!!(reg.json && (reg.json.publicKey || reg.json.challenge || reg.json.options)), 'الرد فيه خيارات WebAuthn', JSON.stringify(reg.json).slice(0, 160));
  if (reg.status === 503) N.ok(/WEBAUTHN_UNAVAILABLE/.test(reg.body), 'غير المفعّل بيقول السبب بكود واضح', reg.body.slice(0, 120));
  N.ok(reg.status !== 403, 'حساب العميل مسموح له يبدأ تسجيل بصمة (مش ٤٠٣)', reg.status + ' ' + reg.body.slice(0, 160));
  const finAnon = await H.call('POST', '/api/webauthn/register-finish', { body: { id: 'x', response: {} } });
  N.ok(finAnon.status === 401 || finAnon.status === 403, 'إتمام التسجيل من غير جلسة مرفوض', finAnon.status + ' ' + finAnon.body.slice(0, 120));

  const lb = await H.call('POST', '/api/webauthn/login-begin', { body: { username: 'no_such_user_xyz' } });
  N.ok([200, 400, 401, 404, 503].includes(lb.status), 'دخول البصمة بيرد رد منظّم لحساب مش موجود (مش ٥٠٠)', lb.status + ' ' + lb.body.slice(0, 140));

  const ce = await H.call('POST', '/api/webauthn/client-error', { body: { error: 'NotAllowedError', where: 'login' } });
  N.ok(ce.status === 200 || ce.status === 204, 'تقرير خطأ المتصفح بيتسجل مش بيضرب', ce.status + ' ' + ce.body.slice(0, 120));

  // ربط المفتاح بالجلسة: التحدي بيتخزن بمفتاح reg:<user_id>، والاعتماد بيتحقق منه ويكتب المفتاح على نفس المستخدم
  const finBad = await H.call('POST', '/api/webauthn/register-finish', { cookie: ck, body: { credential: { id: 'bogus', response: {} } } });
  N.ok(finBad.status === 400, 'إتمام التسجيل بمفتاح غير صالح بيترفض', finBad.status + ' ' + finBad.body.slice(0, 160));
  const D = require('../db');
  N.ok(D.db.prepare('SELECT COUNT(*) c FROM webauthn_creds').get().c === 0, 'مفيش مفتاح اتخزن من محاولة فاشلة');

  H.ins('parties', { code: 'CL-PK2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck2 = H.sess(H.user('pk_client2', 'portal', { party: 'CL-PK2', perms: JSON.stringify({ owner: true }) }));
  await H.call('POST', '/api/webauthn/register-begin', { cookie: ck2, body: {} });   // جلسة تانية عندها تحدّي خاص بيها
  const cross = await H.call('POST', '/api/webauthn/register-finish', { cookie: ck2, body: { credential: { id: 'bogus2', response: {} } } });
  N.ok(cross.status === 400, 'تحدّي مستخدم مايتقفلش بمفتاح غلط ولا بيتخطى التحقق', cross.status + ' ' + cross.body.slice(0, 160));

  // ---------- بيانات المستلم ----------
  H.ins('offers', { code: 'ORD-RCV-1', date: H.D.now().slice(0, 10), client: 'CL-PK', status: 'جديد', approval: 'معتمد', cargo: 'حديد', tons: 20, truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'أسيوط', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, ins_type: 'uninsured', cargo_value: 400000, deliver_by: H.D.now().slice(0, 10), receiver_name: 'أحمد المستلم', receiver_phone: '01000000001', receiver_note: 'يسلم بعد ٥ العصر' });
  H.D.bump && H.D.bump();

  const one = await H.call('GET', '/api/portal/requests/ORD-RCV-1', { cookie: ck });
  N.ok(one.status === 200 && one.json && one.json.receiver_name === 'أحمد المستلم', 'اسم المستلم بيرجع على الطلب للعميل', one.status + ' ' + one.body.slice(0, 200));
  N.ok(one.json && one.json.receiver_phone === '01000000001' && one.json.receiver_note === 'يسلم بعد ٥ العصر', 'تليفون المستلم والملاحظة بيرجعوا', JSON.stringify({ p: one.json && one.json.receiver_phone, n: one.json && one.json.receiver_note }));

  const put = await H.call('PUT', '/api/portal/requests/ORD-RCV-1', { cookie: ck, body: { receiver_note: 'يسلم قبل الظهر' } });
  N.ok(put.status === 200, 'تعديل ملاحظة المستلم من البوابة مسموح', put.status + ' ' + put.body.slice(0, 160));
  const two = await H.call('GET', '/api/portal/requests/ORD-RCV-1', { cookie: ck });
  N.ok(two.json && two.json.receiver_note === 'يسلم قبل الظهر', 'التعديل اتسجل فعلاً', two.json && two.json.receiver_note);

  const badPut = await H.call('PUT', '/api/portal/requests/ORD-RCV-1', { cookie: ck, body: { tons: 99 } });
  N.ok(badPut.status === 400 || badPut.status === 403, 'تعديل الحمولة بعد التسعير مرفوض (خارج الحقول الآمنة)', badPut.status + ' ' + badPut.body.slice(0, 160));

  // الشاشة نفسها: الفورم فيه خانات المستلم والتعديل بيبعت نفس الأسماء
  const fs = require('node:fs'), path = require('node:path');
  const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  N.ok(/'receiver_name'/.test(A) && /receiver_phone/.test(A) && /receiver_note/.test(A), 'خانات المستلم موجودة في فورم الطلب');
  N.done();
})();
