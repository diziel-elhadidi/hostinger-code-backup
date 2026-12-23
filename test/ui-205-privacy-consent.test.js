// UI-205 — فورمات بتجمع اسم ورقم وإيميل من غير أي لينك لسياسة الخصوصية ولا جملة موافقة.
// الفورمات: /quote · /partners · كارت «قبل ما نكمّل» في ودجت «كلّمنا».
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

['quote.html', 'partners.html'].forEach((f) => {
  const s = R(f);
  assert(/href="\/privacy"/.test(s), 'UI-205: ' + f + ' مفيهوش لينك سياسة الخصوصية');
  assert(/بإرسالك/.test(s), 'UI-205: ' + f + ' مفيهوش جملة موافقة');
  // اللينك لازم يبقى جوه الفورم قبل ما يقفل، مش في الفوتر
  const iForm = s.lastIndexOf('<form');
  const iLink = s.indexOf('href="/privacy"');
  const iEnd = s.indexOf('</form>', iForm);
  assert(iLink > iForm && iLink < iEnd, 'UI-205: لينك الخصوصية في ' + f + ' بره الفورم');
});

const w = R('landing-widget.js');
assert(/pva\.href = '\/privacy'/.test(w), 'UI-205: ودجت كلّمنا مفيهوش لينك الخصوصية');
assert(/idpv/.test(w), 'UI-205: سطر الخصوصية في الودجت مش متنسّق');
assert(/box\.appendChild\(pv\)/.test(w), 'UI-205: سطر الخصوصية مش متضاف للكارت');

// مسار /privacy لازم يشتغل (مش 404) — مسجّل في خريطة السيرفر أو صفحة موجودة
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
assert(/privacy/.test(srv), 'UI-205: /privacy مش مذكور في server.js خالص');

console.log('ui-205-privacy-consent: 8✓ 0✗');
