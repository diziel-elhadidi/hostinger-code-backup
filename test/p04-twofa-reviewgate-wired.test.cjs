'use strict';
// TWOFA-REVIEWGATE-WIRED — حارس كود المراجعة كان مبني ومش موصول.
//   `twofa.reviewGate` متصدّر وصفر نداءات ⇒ حساب مراجعة (review_account=1) عليه كود مراجعة ثابت
//   كان بيدخل من غير ما يتسأل عنه أبدًا. الفحص على مسار الدخول الحقيقي.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('twofa-reviewgate');
  try {
    const D = s.D, now = new Date().toISOString();
    const h = D.hashPw('Rev!pass1234');
    D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,review_account,must_change,created_at) VALUES('rev-acc','حساب مراجعة','admin',?,?,1,1,0,?)")
      .run(h.salt, h.hash, now);
    // القيمة المتخزنة = sha(الكود) مش الكود نفسه (reviewCodeOk بيقارن hash)
    D.setSetting('twofa_review_code', require('node:crypto').createHash('sha256').update('dz2fa|998877').digest('hex'));
    D.setSetting('twofa_login_required', false);

    const post = (body) => fetch(s.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(body) });
    const noCode = await post({ username: 'rev-acc', password: 'Rev!pass1234' });
    const noTxt = await noCode.text();
    ok('١) من غير كود: مابيدخلش', noCode.status === 400, 'status=' + noCode.status + ' ' + String(noTxt).slice(0, 70));
    ok('٢) الرد بيطلب كود المراجعة', /كود المراجعة/.test(noTxt), String(noTxt).slice(0, 60));

    const badCode = await post({ username: 'rev-acc', password: 'Rev!pass1234', code: '000000' });
    ok('٣) كود غلط: مابيدخلش', badCode.status === 400, 'status=' + badCode.status);

    const goodCode = await post({ username: 'rev-acc', password: 'Rev!pass1234', code: '998877' });
    const gTxt = await goodCode.text();
    ok('٤) الكود الصح: بيدخل', goodCode.status === 200, 'status=' + goodCode.status + ' ' + String(gTxt).slice(0, 60));
  } finally { await s.close(); }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
