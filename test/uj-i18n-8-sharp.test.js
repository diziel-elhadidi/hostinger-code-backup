'use strict';
// test/uj-i18n-8-sharp.test.js — UJ-I18N-8: الإشعار بلغتين (عربي + إنجليزي في نفس الصف)
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/tdi8-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; }
try { stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }); } catch (e) { }
try { stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } }); } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const NT = require(path.join(ROOT, 'notify'));
try { D.db.prepare('INSERT OR IGNORE INTO users(id,username,role,active,name) VALUES(?,?,?,?,?)').run(9001, 'i18n8_test', 'admin', 1, 'اختبار'); } catch (e) { }
const n = NT.notify([9001], { title: 'نقلة جديدة', body: 'النقلة اتسندت', title_en: 'New trip', body_en: 'Trip assigned', tag: 'i18n8', type: 'trip' });
ok('الإشعار اتسجل', n === 1, n);
const row = D.db.prepare('SELECT * FROM notifications WHERE user_id=9001 ORDER BY id DESC LIMIT 1').get();
ok('العربي محفوظ في title/body', !!row && row.title === 'نقلة جديدة' && row.body === 'النقلة اتسندت', row && row.title);
ok('الإنجليزي محفوظ في title_en/body_en', !!row && row.title_en === 'New trip' && row.body_en === 'Trip assigned', row && row.title_en);
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
