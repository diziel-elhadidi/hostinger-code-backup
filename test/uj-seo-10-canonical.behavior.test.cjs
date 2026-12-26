'use strict';
// ============================================================================
// UJ-SEO-10 — صفحة الهبوط ما يطلعش فيها أكتر من canonical واحد
//   العيب: index.html بقى فيه canonical ثابت، وhomeHtml كانت بتحط بتاع baseOf فوقه،
//   فالصفحة بتطلع بـcanonical اتنين ومحركات البحث بتضرب صفحة العميل وبرود مع بعض.
//   القياس سلوكي: ناتج HTML النهائي — عدد وسوم canonical وقيمة href بتاعها.
//   الإصلاح: 86e0e82c · الأب: 86e0e82c^
//   node test/uj-seo-10-canonical.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('seo10-');
const seo = require('../seo');
let pass = 0, fail = 0;
const CODE = 'UJ-SEO-10';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};
const RAW = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><link rel="canonical" href="https://diziel.com/"><title>ديزل</title><meta name="description" content="قديم"></head><body><div id="app"></div></body></html>';
const count = (s) => (String(s).match(/<link rel="canonical"/g) || []).length;
try {
  const out = seo.homeHtml('https://test.diziel.app', RAW);
  ok('الصفحة فيها canonical واحد بس', count(out) === 1, { count: count(out) });
  ok('وقيمته عنوان الدومين اللي بيتخدم الصفحة', /<link rel="canonical" href="https:\/\/test\.diziel\.app\/"/.test(out), (out.match(/<link rel="canonical"[^>]*>/) || [])[0]);
  ok('ومفيش canonical ثابت قديم', !/href="https:\/\/diziel\.com\/"/.test(out), (out.match(/<link rel="canonical"[^>]*>/g) || []).join(' | '));
  ok('والعنوان (title) لسه واحد', (String(out).match(/<title>/g) || []).length === 1, (String(out).match(/<title>/g) || []).length);
  ok('وog:url بيشاور على نفس الدومين', /<meta property="og:url" content="https:\/\/test\.diziel\.app\/">/.test(out));
  const out2 = seo.homeHtml('https://diziel.com', RAW);
  ok('ونفس الحاجة على دومين برود', count(out2) === 1 && /<link rel="canonical" href="https:\/\/diziel\.com\/"/.test(out2), { count: count(out2) });
} catch (e) { ok('homeHtml بتشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
