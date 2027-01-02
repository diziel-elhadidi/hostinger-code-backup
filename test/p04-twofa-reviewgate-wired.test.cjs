'use strict';
// TWOFA-REVIEWGATE-WIRED — حارس كود المراجعة لازم يبقى موصول على مسار الدخول الحقيقي.
//   `twofa.reviewGate` كان مبني ومش موصول ⇒ حساب مراجعة بكود ثابت بيدخل من غير ما يتسأل عنه.
//   الفحص على مسار الدخول نفسه (POST /api/login) مش على الدالة.
//   (٢ يناير ٢٠٢٧) كان بيعتمد على test/_browserharness.js المش موجود ⇒ كان بيموت قبل أول فحص.
//   بقى على _evharness زي باقي التيستات.
//   node test/p04-twofa-reviewgate-wired.test.cjs
const H = require('./_evharness').boot('twofareview');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const now = new Date().toISOString();
  const h = D.hashPw('Rev!pass1234');
  D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,review_account,must_change,created_at) VALUES('rev-acc','حساب مراجعة','reviewer',?,?,1,1,0,?)").run(h.salt, h.hash, now);
  // القيمة المتخزنة = sha256('dz2fa|' + الكود)
  D.setSetting('twofa_review_code', require('node:crypto').createHash('sha256').update('dz2fa|998877').digest('hex'));
  D.setSetting('twofa_login_required', false);
  D.setSetting('review_mode', 1);   // REVIEW-GATE-KEY: الباب بيتفتح بالمفتاح + الدور + العلامة

  const post = (body) => H.call('POST', '/api/login', { body });
  const noCode = await post({ username: 'rev-acc', password: 'Rev!pass1234' });
  const noTxt = String((noCode && (noCode.body || noCode.json)) || '');
  ok(noCode.status === 400, '١) من غير كود: مابيدخلش', 'status=' + noCode.status + ' ' + noTxt.slice(0, 80));
  ok(/كود المراجعة/.test(noTxt), '٢) الرد بيطلب كود المراجعة', noTxt.slice(0, 60));

  const badCode = await post({ username: 'rev-acc', password: 'Rev!pass1234', code: '000000' });
  ok(badCode.status === 400, '٣) كود غلط: مابيدخلش', 'status=' + badCode.status);

  const goodCode = await post({ username: 'rev-acc', password: 'Rev!pass1234', code: '998877' });
  const gTxt = String((goodCode && (goodCode.body || goodCode.json)) || '');
  ok(goodCode.status === 200, '٤) الكود الصح: بيدخل', 'status=' + goodCode.status + ' ' + gTxt.slice(0, 60));

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
