'use strict';
// ============================================================================
// PROD-TRAILING-SLASH (2026-12-22)
// العيب الحي: /privacy/ = ٤٠٤ · /how-we-work/ = ٤٠٤ · /partners/ = ٤٠٤
// بينما /terms/ · /faq/ · /prices/ · /download/ … كلهم ٢٠٠. نفس نوع الصفحة بيشتغل
// بسلاش أو لأ حسب إن كان له راوت صريح — تفاوت بيوقّع المستخدم على ٤٠٤.
//   node test/prod-trailing-slash.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let TS = null; try { TS = require('../trailingslash'); } catch (e) {}
ok(!!TS, 'trailingslash.js موجود');
const norm = (p, fn) => (TS ? TS.normalize(p, fn) : p);
const exists = (rel) => fs.existsSync(path.join(ROOT, 'public', rel)) || fs.existsSync(path.join(ROOT, 'templates', 'legal', rel));

for (const [slashed, want] of [['/privacy/', '/privacy'], ['/how-we-work/', '/how-we-work'], ['/partners/', '/partners']]) {
  ok(exists(want.slice(1) + '.html'), want + '.html موجود في public (شرط الإصلاح)');
  ok(norm(slashed, exists) === want, slashed + ' → ' + want);
}

ok(norm('/', exists) === '/', 'الرئيسية / زي ما هي');
for (const p of ['/site-preview/privacy/', '/site-preview-v1/account-deletion/', '/app/client/', '/icons/', '/nonexistent-page/']) {
  ok(norm(p, exists) === p, p + ' زي ما هي (مجلد أو مش موجود)');
}

for (const p of ['/faq/', '/prices/', '/routes/', '/trucks/', '/cargo/', '/international/']) {
  ok(norm(p, exists) === p.replace(/\/$/, ''), p + ' → من غير سلاش (نفس الصفحة)');
}
// /download/ و/calculator/ مفيش لهم ملف .html — بترد ٢٠٠ من راوتاتها
for (const p of ['/download/', '/calculator/']) {
  ok(norm(p, exists) === p, p + ' زي ما هي (بتتخدم من راوت مش ملف)');
}

{
  const S = rd('server.js');
  ok(S.indexOf("require('./trailingslash').normalize(pth") > 0, 'server.js: بيستخدم trailingslash.normalize على pth');
  ok(/let pth = url\.pathname[\s\S]{0,400}trailingslash'\)\.normalize\(pth/.test(S), 'server.js: pth مطبَّع مرة واحدة قبل أي استخدام');
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
