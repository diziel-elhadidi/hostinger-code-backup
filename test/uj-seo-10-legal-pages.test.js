'use strict';
// test/uj-seo-10-legal-pages.test.js — 2026-12-22 · UJ-SEO-10 (جزء الريبو)
//
// العيب في الريبو: public/terms.html مفيهاش canonical خالص، وpublic/index.html كمان.
// (الجزء الحيّ — /terms/ar/ الـcanonical بتاعه على صفحة إنجليزي — مش في الريبو؛
//  الصفحات الحيّة بتيجي من بناء تاني، مسجّل في تقرير الانحراف INFRA-LIVE-REPO-DRIFT.)
//
// بيفشل على الكود القديم (terms.html وindex.html بدون canonical) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

for (const [rel, want] of [['templates/legal/terms.html', 'https://diziel.com/terms/'], ['public/index.html', 'https://diziel.com/']]) {
  const t = read(rel);
  const m = t.match(/<link rel="canonical" href="([^"]+)"/);
  ok(!!m, rel + ': فيه canonical', m && m[1]);
  ok(m && m[1] === want, rel + ': الـcanonical صح', m && m[1]);
}

// الصفحات القانونية التانية لسه عليها canonical على .com (مش .app)
for (const rel of ['templates/legal/privacy.html', 'public/en/privacy.html', 'public/prices.html']) {
  const t = read(rel);
  const m = t.match(/<link rel="canonical" href="([^"]+)"/);
  ok(!m || m[1].indexOf('diziel.com') > 0, rel + ': canonical على .com', m && m[1]);
}

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
