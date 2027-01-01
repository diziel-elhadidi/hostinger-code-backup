'use strict';
// ============================================================================
// REQUEST-BODY-ACCEPTANCE — الموافقة في مكان والقراءة من مكان تاني.
//   العيب: الشاشة بتسجل «أوافق على السعر» في pricing_state، والسيرفر بيقرا price_accepted
//   ⇒ 400 والطلب مايتسجلش، والرسالة نفسها فيها التناقض (pricing_state=accepted · price_accepted=false).
//   الفحص: الـbody بياخد القيمتين من **نفس الحالة**، والقيم بتتحسب بالشروط الصح.
//   التشغيل: node test/REQUEST-BODY-ACCEPTANCE.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, d) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (d === undefined ? '' : ' — ' + String(d).slice(0, 160)))); };

// ١) نحسب _priceOk و_termsOk من المصدر نفسه ونشغّلهم على حالات حقيقية
const mp = src.match(/const _priceOk = (.+?);\n/);
const mt = src.match(/const _termsOk = (.+?);\n/);
t('١) فيه حساب واحد للموافقتين', !!mp && !!mt);
if (mp && mt) {
  const priceOk = new Function('priceState', 'priceAckBox', 'return (' + mp[1] + ');');
  const termsOk = new Function('ptChk', 'ptInfo', 'termsAckBox', 'return (' + mt[1] + ');');
  t('٢) زر «أوافق على السعر» (pricing_state=accepted) ⇒ price_accepted=true', priceOk('accepted', null) === true);
  t('٣) مفيش موافقة ⇒ false', priceOk('needs_quotes', null) === false);
  t('٤) «أطلب تسعير» ⇒ false', priceOk('needs_quotes', { checked: false }) === false);
  t('٥) قبول مسجل على السيرفر (ptInfo.accepted) ⇒ terms_ack=true', termsOk(false, { accepted: true }, null) === true);
  t('٦) إقرار في المراجعة (ptChk) ⇒ terms_ack=true', termsOk(true, null, null) === true);
  t('٧) مفيش أي قبول ⇒ terms_ack=false', termsOk(false, { accepted: false }, { checked: false }) === false);
}
// ٨) الـbody بيستخدم المتغيّرين، مش تعبيرين منفصلين
t('٨) الـbody بياخد price_accepted وterms_ack من نفس الحساب', /const b = \{ terms_ack: _termsOk, price_accepted: _priceOk,/.test(src));

console.log('\nREQUEST-BODY-ACCEPTANCE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
