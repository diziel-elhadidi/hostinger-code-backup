'use strict';
// test/readonly-role.test.js — دور readonly حقيقي: بيقرا ومالوش أي كتابة على أي كيان (2026-12-22).
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.ROTEST_DIR || path.join(require('node:os').homedir(), '.dz-test-readonly');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

let M = null, SEC = null;
try { M = require('../meta'); } catch (e) { ok('meta.js بيتحمّل', false, e && e.message); }
try { SEC = require('../sec2fa'); } catch (e) { ok('sec2fa.js بيتحمّل', false, e && e.message); }

if (M) {
  ok('الدور readonly معرّف', !!(M.ROLES && M.ROLES.readonly), M.ROLES && M.ROLES.readonly);
  ok('الدور readonly ظاهر في قايمة الأدوار', (M.FIXED.roles || []).includes('قراءة فقط'));
  ok('readonly مش في ALL', !(M.ALL || []).includes('readonly'));
  const ents = M.entities || {};
  const hits = [];
  for (const k of Object.keys(ents)) {
    const e = ents[k] || {};
    for (const f of ['create', 'update', 'delete']) if ((e[f] || []).includes('readonly')) hits.push(k + '.' + f);
  }
  ok('صفر صلاحية كتابة على أي كيان (' + Object.keys(ents).length + ' كيان)', hits.length === 0, hits.slice(0, 8));
  const lists = ['FINANCE', 'MONEY', 'WRITE_FIN', 'PRICING'];
  const inList = lists.filter((k) => Array.isArray(M[k]) && M[k].includes('readonly'));
  ok('مش في أي قايمة فلوس/تسعير', inList.length === 0, inList);
  if (SEC) ok('مش دور حساس بالقوة', SEC.isSensitive('readonly') === false, SEC.isSensitive('readonly'));
}

if (pass + fail === 0) { console.log('FAIL: صفر فحوص اتشغّلت — مفيش دليل'); process.exit(1); }
console.log('readonly-role: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
