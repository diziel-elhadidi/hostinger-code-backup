'use strict';
// test/uj-sec-uploadhash-sharp.test.js — UJ-SEC-UPLOADHASH
// فحص البصمة محصور على صاحب الملف: حساب تاني بنفس البصمة مايعرفش إنها موجودة (مفيش أوراكل)
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-uph-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const U = require(path.join(ROOT, 'uploads'));
U.ensure();
const SHA = 'a'.repeat(64);
ok('البصمة بتتحسب من المحتوى', U.hashOfB64('data:image/png;base64,' + Buffer.from('hello').toString('base64')).length === 64);
U.remember(SHA, 'owner-A', 'trucks', 'TR-1', 11);
const mine = U.findByHash(SHA, 'owner-A');
ok('صاحب الملف بيشوف بصمته', !!mine && mine.attachment_id === 11, mine && mine.attachment_id);
const other = U.findByHash(SHA, 'owner-B');
ok('حساب تاني مايشوفش البصمة (مفيش أوراكل)', other === null, JSON.stringify(other));
ok('من غير مالك مفيش رد', U.findByHash(SHA, null) === null && U.findByHash(null, 'owner-A') === null);
ok('الفحص بيرجع نفس النتيجة مرتين (مفيش تفرّق)', JSON.stringify(U.findByHash(SHA, 'owner-B')) === JSON.stringify(U.findByHash(SHA, 'owner-B')));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
