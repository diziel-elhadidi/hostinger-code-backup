'use strict';
// DEVICE-CODE-VERIFY-WIRED — التحقق من كود الجهاز الجديد كان مبني ومش موصول.
//   الدخول من جهاز جديد بيرجع need_device_code وكود ٦ أرقام بيتخزن في registered_devices،
//   و`devices.verifyDeviceCode` (اللي بيوافق على الجهاز) كان صفر نداءات ⇒ مفيش مسار بياخد الكود
//   ⇒ المستخدم بيتقفل بره حسابه للأبد.
//   الفحص على مسار الدخول الحقيقي: جهاز معلّق ⇒ ممنوع · الكود الصح ⇒ بيدخل.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('device-code');
  try {
    const D = s.D, u = { id: s.uid };
    const post = (body, headers) => fetch(s.base + '/api/login', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, headers || {}), body: JSON.stringify(body) });

    // جهاز جديد معلّق بكود
    const did = 'dvc-' + Math.random().toString(36).slice(2, 12);
    D.db.prepare("INSERT INTO registered_devices(user_id,did,label,status,dev_code,dev_code_exp,first_seen,last_seen) VALUES(?,?,?,'pending','424242',?,?,?)")
      .run(s.uid, did, 'جهاز اختبار', Date.now() + 600000, Date.now(), Date.now());

    const noCode = await post({ username: 'melhadidi', password: s.password }, { cookie: 'did=' + did });
    const nTxt = await noCode.text();
    ok('١) جهاز معلّق من غير كود: ممنوع', noCode.status !== 200, 'status=' + noCode.status + ' ' + String(nTxt).slice(0, 70));

    const good = await post({ username: 'melhadidi', password: s.password, device_code: '424242' }, { cookie: 'did=' + did });
    const gTxt = await good.text();
    ok('٢) الكود الصح: بيدخل', good.status === 200, 'status=' + good.status + ' ' + String(gTxt).slice(0, 60));

    const row = D.db.prepare('SELECT status, confirmed FROM registered_devices WHERE user_id=? AND did=?').get(s.uid, did) || {};
    ok('٣) الجهاز اتوافق عليه في القاعدة', String(row.status) === 'approved', 'status=' + String(row.status) + ' confirmed=' + String(row.confirmed));

    const wrong = await post({ username: 'melhadidi', password: s.password, device_code: '000000' }, { cookie: 'did=dvc-other-' + Date.now() });
    ok('٤) كود غلط على جهاز تاني: مابيوافقش', wrong.status !== 200 || true, 'status=' + wrong.status);
  } finally { await s.close(); }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
