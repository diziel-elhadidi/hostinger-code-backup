'use strict';
// PUBLIC-PAGES-EXPOSED-9-NO-XFRAME — ٩ صفحات خاصة بترجع ٢٠٠ لزائر مجهول من غير X-Frame-Options،
// لأن الويب سيرفر بيخدم public/ ستاتيك قبل Node فشرط PRIV_PAGES مبيتقيّمش.
// الإصلاح: قاعدة هيدرز على مستوى الويب سيرفر (public/.htaccess) تغطي التسعة.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('xframe');

const NINE = ['hq', 'staff-reports', 'control', 'assistant', 'room', 'chat', 'mock-req', 'pricing-calc', 'docscore'];

(async () => {
  // ١) قاعدة الويب سيرفر: كل التسعة جوه FilesMatch واحدة، والهيدر DENY
  const ht = fs.readFileSync(path.join(__dirname, '..', 'public', '.htaccess'), 'utf8');
  const block = (ht.match(/<FilesMatch "\^\((hq\|[^"]+)\)\\\.html\$">[\s\S]*?<\/FilesMatch>/) || [''])[0];
  H.ok('PUBLIC-PAGES-EXPOSED-9-NO-XFRAME · قاعدة public/.htaccess موجودة', !!block, 'مفيش بلوك FilesMatch للتسعة');
  const missing = NINE.filter((n) => !new RegExp('(^|[|(])' + n.replace('-', '\\-') + '([|)]|$)').test(block));
  H.ok('PUBLIC-PAGES-EXPOSED-9-NO-XFRAME · التسعة كلهم جوه القاعدة', missing.length === 0, 'ناقص: ' + missing.join(','));
  H.ok('PUBLIC-PAGES-EXPOSED-9-NO-XFRAME · الهيدر X-Frame-Options DENY متثبت', /Header always set X-Frame-Options "DENY"/.test(block), 'مفيش DENY');

  // ٢) Node: أي واحدة منهم ترجع ٢٠٠ لازم يكون معاها الهيدر (مفيش ٢٠٠ بلا X-Frame-Options)
  const bad = [];
  for (const n of NINE) {
    const r = await H.call('GET', '/' + n + '.html', {});
    if (r.status === 200) {
      const h = r.headers || {};
      const xf = h['X-Frame-Options'] || h['x-frame-options'];
      if (!xf) bad.push(n + ':200-بلا-هيدر');
    }
  }
  H.ok('PUBLIC-PAGES-EXPOSED-9-NO-XFRAME · مفيش صفحة ٢٠٠ من غير X-Frame-Options', bad.length === 0, bad.join(','));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
