'use strict';
// test/uj-vendor-09-sharp.test.js — UJ-VENDOR-09: الربط بالعربية أو الأسطول
// المورد/المالك بيقدر يربط عربيته بملفه من بوابة الصلاحيات (fleet)، والصلاحية مقصورة على المورد والمالك
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-v09-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
ok('صلاحية «الأسطول» معرّفة في البوابة', /fleet\s*:/.test(src));
const m = src.match(/fleet\s*:\s*\[([^\]]*)\]/);
ok('الصلاحية للمورد والمالك بس', !!m && /supplier/.test(m[1]) && /owner/.test(m[1]), m && m[1]);
ok('مفيش عميل في صلاحية الأسطول', !!m && !/client/.test(m[1]), m && m[1]);
ok('البوابة بتستخدم الصلاحية في مسار', (src.match(/fleet/g) || []).length >= 2, (src.match(/fleet/g) || []).length);
ok('الربط بيسأل عن العربية', /truck/i.test(src) && /fleet/i.test(src));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
