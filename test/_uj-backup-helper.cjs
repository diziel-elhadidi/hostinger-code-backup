'use strict';
// مساعد مشترك لاختبارات النسخ الاحتياطي (UJ-ADMIN-07 · UJ-AR-04 · UJ-IT-3).
// بيجهّز قاعدة اختبار ويعمل بوت لـdb.js ويرجّع أدوات الفحص.
const path = require('node:path'); const fs = require('node:fs');
function boot(tag) {
  const EXT = process.env.DATA_DIR || null;
  const DIR = EXT || path.join(__dirname, '..', '.testdata-' + tag);
  const OWN = !EXT;
  if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
  try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
    exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
  try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
  const D = require('../db');
  return { D, DIR, OWN, cleanup: () => { if (OWN) fs.rmSync(DIR, { recursive: true, force: true }); } };
}
function mk() { let pass = 0, fail = 0; const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } }; return { ok, done: () => { console.log('\n' + pass + ' pass · ' + fail + ' fail'); return fail; } }; }
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
module.exports = { boot, mk, read };
