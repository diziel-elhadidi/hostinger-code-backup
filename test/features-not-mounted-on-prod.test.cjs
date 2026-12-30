'use strict';
// ============================================================================
// test/features-not-mounted-on-prod.test.cjs — FEATURES-NOT-MOUNTED-ON-PROD
//   البند: «مركز العملات والإشعارات الدائنة: ٤ مسارات ٤٠٤ على برود» — الراوترات مش مركّبة.
//   نوع الإقفال: **بدليل وجود** — الكوميت fafa8f1 بيضيف التيست بس؛ الموديولين والراوترات
//   موجودين في الأب f8a96fbd (`git show fafa8f1^:creditnotes.js` و`fxcenter.js` فيهم route).
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const stmt = { get: () => null, all: () => [], run: () => ({}) };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => stmt, exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, noTest: () => '', now: () => '2026-12-25T00:00:00Z' } };

function ctx(pth, method) {
  const out = { sent: null, err: null };
  return { out, ctx: { req: { headers: {} }, res: {}, url: new URL('http://x/api/' + pth.join('/')), p: pth, method,
    u: { id: 1, username: 'tester', role: 'accountant' },
    send: (res, status, body) => { out.sent = { status, body }; return true; },
    readBody: async () => ({}),
    forbid: (m) => { const e = new Error(m || 'forbidden'); e.status = 403; throw e; },
    bad: (m) => { const e = new Error(m || 'bad'); e.status = 400; throw e; },
    nf: (m) => { const e = new Error(m || 'not found'); e.status = 404; throw e; } } };
}

(async () => {
  // creditnotes: الراوتر بيمسك عائلته — النداء بيوصل للمعالج (خطأ نطاق) مش «المسار غير موجود»
  let CN = null, e1 = null;
  try { CN = require('../creditnotes'); } catch (e) { e1 = e; }
  ok(!!CN && typeof CN.route === 'function', 'FEATURES-MOUNTED: creditnotes بيسدّد route', e1 && e1.message);
  const a = ctx(['credit-notes', '999'], 'GET');
  let err = null, r = null;
  try { r = await CN.route(a.ctx); } catch (e) { err = e; }
  ok((err && !/المسار غير موجود/.test(String(err.message))) || r === true || (a.out.sent && a.out.sent.status),
    'FEATURES-MOUNTED: creditnotes بيمسك مساراته (وصل للمعالج مش ٤٠٤ من الموزّع)', { r, err: err && String(err.message).slice(0, 60) });

  // fxcenter: موصول في server.js بالراوتر
  const SRV = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  ok(/require\('\.\/fxcenter'\)\.route\(/.test(SRV), 'FEATURES-MOUNTED: fxcenter.route موصول في server.js', null);
  ok(/EXT_CN/.test(SRV), 'FEATURES-MOUNTED: creditnotes موصول في server.js (EXT_CN)', null);
  let FX = null, e2 = null;
  try { FX = require('../fxcenter'); } catch (e) { e2 = e; }
  ok(!!FX && typeof FX.route === 'function', 'FEATURES-MOUNTED: fxcenter بيسدّد route', e2 && e2.message);

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
