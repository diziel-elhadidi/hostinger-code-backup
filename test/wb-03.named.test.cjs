'use strict';
// ============================================================================
// WB-03 — ممنوع تسريب أرقام التواصل في الصفحات العامة
//   العيب: أرقام موبايل مكشوفة في صفحات الموقع العامة (quote.html وغيرها).
//   التيست: بيطلب كل صفحة HTML عامة من السيرفر نفسه (اللي الزائر بياخده) وبيدوّر
//   على نمط رقم موبايل مصري — أي رقم = فشل.
//   الأب: 22db20ae · الإصلاح: 742423a4
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('wb-03');
const CODE = 'WB-03';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const dir = path.join(__dirname, '..', 'public');
  const pages = fs.readdirSync(dir).filter((f) => /\.html$/.test(f)).sort();
  ok(pages.length > 20, 'فيه صفحات عامة تتفحص (' + pages.length + ')', pages.length);
  // 01012345678 هو الرقم النموذجي المكتوب في تصميم الصفحات (مش رقم حد) — بيتستثنى صريح
  const PLACEHOLDER = /^0?1012345678$/;
  const RE = /(?:^|[^\d])(?:\+?20)?0?1[0125]\d{8}(?![\d])/g;
  const hits = [];
  for (const f of pages) {
    const r = await H.call('GET', '/' + f, {});
    if (r.status !== 200) continue;
    const body = String(r.body);
    let m; RE.lastIndex = 0;
    while ((m = RE.exec(body))) {
      const num = String(m[0]).replace(/[^\d]/g, '');
      if (PLACEHOLDER.test(num)) continue;
      hits.push(f + ' → ' + num);
    }
  }
  ok(hits.length === 0, 'مفيش أرقام موبايل مكشوفة في ' + pages.length + ' صفحة عامة', hits.slice(0, 8).join(' · '));

  const q = await H.call('GET', '/quote.html', {});
  ok(q.status === 200 && !/(?:^|[^\d])(?:\+?20)?0?1[0125]\d{8}(?![\d])/.test(String(q.body).replace(/0?1012345678/g, '')), 'صفحة عرض السعر (quote.html) نضيفة من الأرقام', q.status);

  H.done(null, { pass, fail });
})();
