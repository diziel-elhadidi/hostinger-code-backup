'use strict';
// ISTEST-FLAG-UNRELIABLE — فلاج is_test ما يقفلش حساب حقيقي في صمت، وما يقولش «باسورد غلط» بدل السبب.
// قبل الإصلاح: أي حساب اسمه بيبدأ بـ clean-/seed-/test. كان بيتقفل 401 برسالة كلمة المرور الغلط،
// حتى لو is_test=0 ودخل قبل كده — والمستخدم الحقيقي يفضل يجرّب باسورد صح.
// بعده: (١) الفلاج بيتقري بأنواعه ('1.0' كمان)، (٢) حارس الاسم على حساب عمره ما دخل بس، (٣) 401 بنفس رسالة
// كلمة السر الغلط (TESTACCOUNT-GUARD: الرد المميّز كان بيكشف وجود الحساب) + سبب واضح في التدقيق.
const H = require('./_evharness').boot('istestflag');

(async () => {
  const login = (un) => H.call('POST', '/api/login', { body: { username: un, password: 'pw-' + un } });

  // ١) حساب حقيقي اسمه بيبدأ بـ clean- ودخل قبل كده ⇒ لازم يدخل (كان بيتقفل)
  H.user('clean-qa-real', 'operations', { is_test: 0, last_login: '2026-12-20T09:00:00Z' });
  const r1 = await login('clean-qa-real');
  H.ok('ISTEST-FLAG-UNRELIABLE · حساب حقيقي (is_test=0) دخل قبل كده مبيتقفلش باسمه', r1.status === 200, 'status ' + r1.status + ' ' + String(r1.body).slice(0, 120));

  // ٢) فلاج is_test مخزّن نص '1.0' (زي ما هو في القاعدة) ⇒ لازم يتقفل
  H.user('qa-flag-text', 'operations', { is_test: '1.0' });
  const r2 = await login('qa-flag-text');
  H.ok('ISTEST-FLAG-UNRELIABLE · is_test نصي (1.0) بيتقفل', r2.status === 401, 'status ' + r2.status);

  // ٣) الرد بيقول السبب الحقيقي مش «باسورد غلط»
  const msg = String((r2.json && r2.json.error) || r2.body || '');
  // TESTACCOUNT-GUARD (قرار لاحق): الرد نفسه رسالة كلمة السر الغلط — مفيش كشف لوجود الحساب. السبب في التدقيق.
  H.ok('ISTEST-FLAG-UNRELIABLE · الرد ما بيكشفش إن الحساب تجريبي (TESTACCOUNT-GUARD)', /اسم المستخدم أو كلمة المرور غير صحيحة/.test(msg) && !/تجريب/.test(msg), msg.slice(0, 120));

  // ٤) حساب مزروع (اسم seed-) عمره ما دخل ⇒ الحارس لسه شغال
  H.user('seed-qa-new', 'operations', { is_test: 0 });
  const r3 = await login('seed-qa-new');
  H.ok('ISTEST-FLAG-UNRELIABLE · حساب مزروع عمره ما دخل لسه بيتقفل', r3.status === 401, 'status ' + r3.status);

  // ٥) القفل بيتكتب في التدقيق بسبب واضح (مفيش قفل في صمت)
  const aud = H.db.prepare("SELECT * FROM audit WHERE action='login_blocked_test' ORDER BY id DESC LIMIT 5").all().map((x) => JSON.stringify(x));
  H.ok('ISTEST-FLAG-UNRELIABLE · سطر تدقيق بسبب القفل موجود', aud.length >= 1 && aud.some((d) => /is_test_flag|seed_name_never_used/.test(d)), 'rows=' + aud.length + ' ' + JSON.stringify(aud).slice(0, 160));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
