// SIGNUP-EMAIL-AFTER-THE-FACT (صف ٢٤٢٧) — المتقدم اللي سجّل بالموبايل بس ماكانش يقدر يضيف إيميل بعد كده:
//   PUT /api/me/onboarding ماكانش بيقبل `email`، فكان لازم يعمل حساب جديد عشان يحط إيميل، والطلب الأصلي
//   يفضل بلا إيميل وonboard.js بيرفض التفعيل. الفحص ده بيثبت إن الإيميل بقى بيتضاف على نفس الصف والمستخدم.
const H = require('./_evharness').boot('signupemail');
const assert = require('assert');

const mkApplicant = (uname, phone) => {
  const h = H.D.hashPw('pw-' + uname);
  const uid = H.ins('users', { username: uname, name: 'متقدم', role: 'applicant', salt: h.salt, hash: h.hash, perms: JSON.stringify({ kind: 'client' }), phone, email: null, active: 1, must_change: 0 });
  const sid = H.ins('signups', { user_id: uid, kind: 'client', name: 'متقدم', phone, status: 'بانتظار المراجعة', created_at: H.D.now() });
  return { uid, sid };
};

(async () => {
  const A = mkApplicant('app1@example.test', '01000000111');
  const ck = H.sess(A.uid);
  const usersBefore = H.db.prepare('SELECT COUNT(*) c FROM users').get().c;

  // ١) الإيميل بيتضاف على الطلب والمستخدم — من غير حساب جديد
  let r = await H.call('PUT', '/api/me/onboarding', { cookie: ck, body: { email: 'new.mail@example.test' } });
  assert.strictEqual(r.status, 200, 'إضافة الإيميل ⇒ ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 160));
  const su = H.db.prepare('SELECT email FROM signups WHERE id=?').get(A.sid);
  const us = H.db.prepare('SELECT email, email_verified FROM users WHERE id=?').get(A.uid);
  assert.strictEqual(String(su.email || ''), 'new.mail@example.test', 'الإيميل اتكتب على صف التسجيل — ' + su.email);
  assert.strictEqual(String(us.email || ''), 'new.mail@example.test', 'الإيميل اتربط بالمستخدم الموجود — ' + us.email);
  assert.strictEqual(Number(us.email_verified), 0, 'الإيميل لسه محتاج تحقق (مش موثّق تلقائيًا)');
  assert.strictEqual(H.db.prepare('SELECT COUNT(*) c FROM users').get().c, usersBefore, 'مفيش مستخدم جديد اتعمل');

  // ٢) إيميل غلط ⇒ ٤٠٠
  r = await H.call('PUT', '/api/me/onboarding', { cookie: ck, body: { email: 'not-an-email' } });
  assert.strictEqual(r.status, 400, 'إيميل غلط ⇒ ٤٠٠ — الفعلي ' + r.status);

  // ٣) إيميل على حساب تاني ⇒ ٤٠٠ برسالة مفهومة
  mkApplicant('app2@example.test', '01000000222');
  r = await H.call('PUT', '/api/me/onboarding', { cookie: ck, body: { email: 'taken@example.test' } });
  assert.strictEqual(r.status, 200, 'إيميل جديد ⇒ ٢٠٠');
  const ck2 = H.sess(H.db.prepare('SELECT id FROM users WHERE username=?').get('app2@example.test').id);
  r = await H.call('PUT', '/api/me/onboarding', { cookie: ck2, body: { email: 'taken@example.test' } });
  assert.strictEqual(r.status, 400, 'إيميل مستخدم على حساب تاني ⇒ ٤٠٠ — الفعلي ' + r.status);
  assert.ok(/مستخدم/.test(String(r.body)), 'الرسالة بتقول إن الإيميل مستخدم — ' + String(r.body).slice(0, 120));

  // ٤) مسار «دخول بالإيميل» مش بيعمل حساب تاني لنفس الشخص
  const before2 = H.db.prepare('SELECT COUNT(*) c FROM users').get().c;
  r = await H.call('POST', '/api/signup/email', { body: { email: 'taken@example.test' } });   // إيميل app1 الحالي
  assert.ok(r.status < 500, 'دخول بالإيميل ماوقعش السيرفر — ' + r.status);
  assert.strictEqual(H.db.prepare('SELECT COUNT(*) c FROM users').get().c, before2, 'مفيش حساب جديد لنفس الإيميل — الفعلي ' + H.db.prepare('SELECT COUNT(*) c FROM users').get().c + ' مقابل ' + before2);

  // ٥) إيميل مش على أي حساب ⇒ بيعمل حساب (المسار لسه شغال، مش اتقفل)
  const before3 = H.db.prepare('SELECT COUNT(*) c FROM users').get().c;
  r = await H.call('POST', '/api/signup/email', { body: { email: 'brand.new@example.test' } });
  assert.ok(r.status < 500, 'إيميل جديد ماوقعش السيرفر — ' + r.status);
  assert.strictEqual(H.db.prepare('SELECT COUNT(*) c FROM users').get().c, before3 + 1, 'إيميل جديد بيعمل حساب زي الأول');

  console.log('SIGNUP-EMAIL-AFTER PASS ' + JSON.stringify({ signup_email: true, user_email: true, verified: 0, no_new_user: true, dup_rejected: 400 }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
