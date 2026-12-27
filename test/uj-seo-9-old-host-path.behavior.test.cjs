'use strict';
// ============================================================================
// UJ-SEO-9 — الدومين القديم بيتحوّل 301 على نفس المسار مش على الروت
//   قبل كده أي لينك قديم (diziel.app/…) كان بيروح على https://diziel.com/
//   فيفقد صفحته. الفحص: هيدر Location نفسه.
//   الإصلاح: cb02059f · الأب: cb02059f^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('seo9-');
const SEO = require('../seo');
let pass = 0, fail = 0;
const CODE = 'UJ-SEO-9';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const call = (host, pathname, search) => {
  const url = new URL('https://' + host + pathname + (search || ''));
  let head = null;
  const res = { writeHead: (code, h) => { head = { code, h }; }, end: () => {}, setHeader: () => {}, getHeader: () => null, headers: {} };
  const req = { method: 'GET', headers: { host } };
  let handled = false;
  try { handled = SEO.redirect(req, res, url); } catch (e) { handled = false; }
  return { handled, head };
};
try {
  const a = call('diziel.app', '/services/pricing');
  ok('دومين قديم + مسار: اتعمل تحويل', a.handled === true && a.head && a.head.code === 301, a.head);
  ok('وLocation بيحافظ على المسار', String((a.head && a.head.h.Location) || '').endsWith('/services/pricing'), a.head && a.head.h.Location);
  const b = call('diziel.app', '/', '?utm=x');
  ok('الروت بيفضل روت مع الـquery', /diziel\.com\/\?utm=x$/.test(String((b.head && b.head.h.Location) || '')), b.head && b.head.h.Location);
  const c = call('diziel.app', '/api/health');
  ok('مسارات التطبيق مش بتتحوّل', c.handled === false, c.head);
} catch (e) { ok('السيناريو بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
