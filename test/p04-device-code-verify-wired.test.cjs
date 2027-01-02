'use strict';
// DEVICE-CODE-VERIFY-WIRED — التحقق من كود الجهاز الجديد كان مبني ومش موصول.
//   الدخول من جهاز جديد بيرجع need_device_code وكود ٦ أرقام بيتخزن في registered_devices،
//   و`devices.verifyDeviceCode` (اللي بيوافق على الجهاز) كان صفر نداءات ⇒ مفيش مسار بياخد الكود
//   ⇒ المستخدم بيتقفل بره حسابه للأبد.
//   الفحص على مسار الدخول الحقيقي: جهاز معلّق ⇒ ممنوع · الكود الصح ⇒ بيدخل.
//   (٢ يناير ٢٠٢٧) كان بيعتمد على test/_browserharness.js المش موجود ⇒ كان بيموت قبل أول فحص.
//   بقى على _evharness زي باقي التيستات.
//   ملاحظة: ترتيب وسائط ok() هنا لسه (اسم، شرط) — التصحيح في الكوميت اللي بعده.
const H = require('./_evharness').boot('devicecode');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const uid = H.user('dev-acc', 'admin');
  const PW = 'pw-dev-acc';
  const now = Date.now();
  const post = (body, cookie) => H.call('POST', '/api/login', { body, cookie });

  // جهاز جديد معلّق بكود
  const did = 'dvc-' + Math.random().toString(36).slice(2, 12);
  D.db.prepare("INSERT INTO registered_devices(user_id,did,label,status,dev_code,dev_code_exp,first_seen,last_seen) VALUES(?,?,?,'pending','424242',?,?,?)")
    .run(uid, did, 'جهاز اختبار', now + 600000, now, now);

  const noCode = await post({ username: 'dev-acc', password: PW }, 'did=' + did);
  const nTxt = String(noCode.body || '');
  ok('١) جهاز معلّق من غير كود: ممنوع', noCode.status !== 200, 'status=' + noCode.status + ' ' + nTxt.slice(0, 70));

  const good = await post({ username: 'dev-acc', password: PW, device_code: '424242' }, 'did=' + did);
  const gTxt = String(good.body || '');
  ok('٢) الكود الصح: بيدخل', good.status === 200, 'status=' + good.status + ' ' + gTxt.slice(0, 60));

  const row = D.db.prepare('SELECT status, confirmed FROM registered_devices WHERE user_id=? AND did=?').get(uid, did) || {};
  ok('٣) الجهاز اتوافق عليه في القاعدة', String(row.status) === 'approved', 'status=' + String(row.status) + ' confirmed=' + String(row.confirmed));

  const wrong = await post({ username: 'dev-acc', password: PW, device_code: '000000' }, 'did=dvc-other-' + Date.now());
  ok('٤) كود غلط على جهاز تاني: مابيوافقش', wrong.status !== 200, 'status=' + wrong.status);

  H.done(null, { pass, fail });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
