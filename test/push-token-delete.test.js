'use strict';
// طلب حذف الحساب بيشيل توكنات FCM — المسارين: بوابة الأطراف و account-deletion-self.
require('./_portal1217')(async ({ D, call, ok, jar, uid, pw }) => {
  // ---- توكن الإشعارات بعد طلب الحذف ----
  const tokens = () => D.db.prepare('SELECT COUNT(*) c FROM push_tokens WHERE user_id=?').get(uid).c;
  const sub = (id, n) => D.db.prepare('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,created_at) VALUES(?,?,?,?,?)').run(id, 'https://push.example/' + n, 'k', 'a', D.now());
  const subs = (id) => D.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE user_id=?').get(id).c;
  sub(uid, 1);
  await call('POST', '/api/notify/token', { token: 'q'.repeat(40), platform: 'android' });
  ok(tokens() === 1, 'التوكن اتسجل', tokens());
  let r = await call('POST', '/api/portal/account/delete', { confirm: 'لا' });
  ok(r.status === 400 && tokens() === 1, 'تأكيد غلط مابيشيلش التوكن', [r.status, tokens()]);
  r = await call('POST', '/api/portal/account/delete', { confirm: 'حذف' });
  ok(r.status === 200, 'طلب الحذف 200', r.j);
  ok(tokens() === 0 && subs(uid) === 0, 'push_tokens و push_subs صفر بعد طلب الحذف', [tokens(), subs(uid)]);

  // المسار التاني للحذف (account-deletion-self) — لغير الأطراف: هنا حساب متقدّم
  const h2 = D.hashPw(pw);
  const uid2 = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,must_change,active,created_at,email,phone) VALUES('01000000018','متقدم اختبار','applicant',?,?,'{\"kind\":\"client\"}',0,1,?,'qa1218@example.com','01000000018')").run(h2.salt, h2.hash, D.now()).lastInsertRowid);
  for (const k of Object.keys(jar)) if (k !== 'dzgate') delete jar[k];
  r = await call('POST', '/api/login', { username: '01000000018', password: pw, remember: 1 });
  ok(r.status === 200, 'دخول المتقدّم', r.j);
  await call('POST', '/api/notify/token', { token: 'w'.repeat(40), platform: 'android' });
  sub(uid2, 2);
  const tokens2 = () => D.db.prepare('SELECT COUNT(*) c FROM push_tokens WHERE user_id=?').get(uid2).c;
  ok(tokens2() === 1, 'توكن المتقدّم اتسجل', tokens2());
  r = await call('POST', '/api/account-deletion-self', { confirm: 'حذف' });
  ok(r.status === 200, 'طلب حذف المتقدّم 200', r.j);
  ok(tokens2() === 0 && subs(uid2) === 0, 'المسار التاني: push_tokens و push_subs صفر', [tokens2(), subs(uid2)]);
});
