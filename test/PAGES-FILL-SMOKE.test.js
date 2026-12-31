'use strict';
// ============================================================================
// test/PAGES-FILL-SMOKE.test.js — ٣١ ديسمبر ٢٠٢٦
//   بعد ما العلامات (زرار واتساب · العنوان · الأرقام · نسب السداد) بقت تتستبدل وقت الخدمة،
//   الفحص ده بيتأكد إن الصفحات المخدومة فعلًا بترد ٢٠٠ **وبلا أي علامة خام** — أي علامة تفلت
//   معناها صفحة بيظهر فيها __ADDR__ للزائر.
//   node test/PAGES-FILL-SMOKE.test.js
// ============================================================================
const H = require('./_evharness').boot('pagefill');
const ok = H.ok;
const URLS = ['/', '/ar/', '/cities/', '/trucks/', '/ar/zones/obour/', '/ar/about/', '/become-agent/', '/privacy/', '/terms/', '/ar/privacy/', '/en/privacy/', '/account-deletion/', '/en/terms/', '/faq/', '/how-we-work/', '/prices/', '/routes/', '/international/'];
(async () => {
  for (const u of URLS) {
    const r = await H.call('GET', u, {});
    const b = String(r.body || '');
    const ph = b.match(/__[A-Z][A-Z0-9_]*__/g) || [];
    ok(r.status === 200, '١) ' + u + ' ⇒ ٢٠٠', r.status);
    ok(ph.length === 0, '٢) ' + u + ' بلا علامة خام', ph.slice(0, 3).join(','));
  }
  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
