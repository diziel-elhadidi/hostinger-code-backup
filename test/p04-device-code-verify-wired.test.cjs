'use strict';
// DEVICE-CODE-VERIFY-WIRED — التحقق من كود الجهاز الجديد كان مبني ومش موصول.
//   الدخول من جهاز جديد بيرجع كود ٦ أرقام بيتخزن في registered_devices، و`devices.verifyDeviceCode`
//   كان صفر نداءات ⇒ الكود بيتخزن ومحدش بيتحقق منه. الفحص على مسار الدخول الحقيقي (POST /api/login)
//   بكوكي did صحيح من DV.newDid() — devices.js:113 بيشترط ٣٢ hex، والـdid المصنوع بالإيد بيرفضه
//   validDid فالسيرفر بيولّد غيره والفحص يقيس صف تاني (ده اللي خلّى الفحص يبان أحمر غلط قبل كده).
//   (٢ يناير ٢٠٢٧) كان بيعتمد على test/_browserharness.js المش موجود ⇒ كان بيموت قبل أول فحص.
//   (٢ يناير ٢٠٢٧) ترتيب وسائط ok() كان (اسم، شرط) فكان بيعدّي دايماً — اتصلّح لـ(شرط، اسم).
//
//   ٢١ ديسمبر ٢٠٢٦ — قرار محمد: باب كود الجهاز اتشال من مسار الدخول. الدخول = كلمة سر أو بصمة.
//   التأكيدين ١ و٤ كانوا بيحرسوا السلوك ده (جهاز معلّق من غير كود ⇒ ممنوع · كود غلط على جهاز تاني
//   ⇒ مابيوافقش) — اتشالوا لأن القرار ده اتلغى، مش لأنهم فشلوا.
//   الضابط السالب: شيل نداء devices.verifyDeviceCode من server.js:2610 ⇒ «الجهاز اتوافق» بتبقى أحمر.
//   node test/p04-device-code-verify-wired.test.cjs
const H = require('./_evharness').boot('devicecode');
const D = H.D;
const DV = require('../devices');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const uid = H.user('dev-acc', 'admin');
  const PW = 'pw-dev-acc';
  const now = Date.now();
  const post = (body, cookie) => H.call('POST', '/api/login', { body, cookie });

  // جهاز معلّق بكود ٦ أرقام — بصيغة did اللي السيرفر بيقبلها
  const did = DV.newDid();
  D.db.prepare("INSERT INTO registered_devices(user_id,did,label,status,dev_code,dev_code_exp,first_seen,last_seen) VALUES(?,?,?,'pending','424242',?,?,?)")
    .run(uid, did, 'جهاز اختبار', now + 600000, now, now);

  const good = await post({ username: 'dev-acc', password: PW, device_code: '424242' }, 'did=' + did);
  ok(good.status === 200, '١) الكود الصح: بيدخل', 'status=' + good.status + ' ' + String(good.body || '').slice(0, 60));

  const row = D.db.prepare('SELECT status, confirmed FROM registered_devices WHERE user_id=? AND did=?').get(uid, did) || {};
  ok(String(row.status) === 'approved', '٢) الجهاز اتوافق عليه في القاعدة (verifyDeviceCode موصول)', 'status=' + String(row.status) + ' confirmed=' + String(row.confirmed));

  // كود غلط على جهاز معلّق تاني: مايعتمدش
  const did2 = DV.newDid();
  D.db.prepare("INSERT INTO registered_devices(user_id,did,label,status,dev_code,dev_code_exp,first_seen,last_seen) VALUES(?,?,?,'pending','111111',?,?,?)")
    .run(uid, did2, 'جهاز اختبار ٢', now + 600000, now, now);
  await post({ username: 'dev-acc', password: PW, device_code: '000000' }, 'did=' + did2);
  const row2 = D.db.prepare('SELECT status FROM registered_devices WHERE user_id=? AND did=?').get(uid, did2) || {};
  ok(String(row2.status) !== 'approved', '٣) كود غلط: الجهاز مابيتوافقش', 'status=' + String(row2.status));

  H.done(null, { pass, fail });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
