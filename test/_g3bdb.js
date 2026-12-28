'use strict';
// _g3bdb.js — تهيئة قاعدة تدريب للاختبارات الموديولية (نمط envguard-stub المستخدم في test/portal-radar-nearby).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-g3b-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const done = (name) => { console.log((fail ? 'FAIL ' : 'PASS ') + name + ' ' + pass + '/' + (pass + fail)); process.exit(fail ? 1 : 0); };
module.exports = { D, ok, done, pass: () => pass, fail: () => fail };
