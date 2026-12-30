'use strict';
// WB-02: رقم الشركة في الصفحات العامة نص مش رابط tel: (قاعدة «مفيش مكالمة»).
const N = require('./_named')('WB-02');
const H = require('./_evharness').boot('named-wb02');
(async () => {
  H.D.setSetting('company_phone', '01099999999', 'test'); H.D.bump && H.D.bump();
  let html = '';
  for (const u of ['/about', '/services', '/contact', '/faq', '/pricing', '/routes']) { const r = await H.call('GET', u); if (r.status === 200 && r.body.includes('01099999999')) { html = r.body; break; } }
  N.ok(!!html, 'صفحة عامة بتعرض رقم الشركة', 'مفيش صفحة رجّعت الرقم');
  const m = html.match(/href="tel:[^"]*"/);
  N.ok(html && !m, 'مفيش رابط tel: في الصفحة العامة', m && m[0]);
  N.done();
})();
