'use strict';
// test/harness-tmp-refusal.test.js — HARNESS-TMP-REFUSAL: البادئة تحت tmpdir مقبولة كدليل مباشر بس
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const G = require(path.join(ROOT, 'envguard'));
const tmp = fs.realpathSync(os.tmpdir());
ok(G.isDrillDir(tmp) === false, '/tmp نفسه مرفوض');
ok(G.isDrillDir(path.join(tmp, 'foo')) === false, '/tmp/foo (بلا بادئة) مرفوض');
ok(G.isDrillDir(path.join(tmp, 'dz-test-abc')) === true, '/tmp/dz-test-abc مقبول');
ok(G.isDrillDir(path.join(tmp, 'dz-test-abc', 'sub')) === false, '/tmp/dz-test-abc/sub (مش مباشر) مرفوض');
ok(G.isDrillDir(path.join(tmp, 'pi-test-xyz')) === true, '/tmp/pi-test-xyz مقبول (نفس القاعدة)');
ok(G.isDrillDir(path.join(tmp, 'foo', 'dz-test-abc')) === false, '/tmp/foo/dz-test-abc (جوه دليل بلا بادئة) مرفوض');
ok(G.isDrillDir('/home/u203575446/domains/dashboard.diziel.app/ops-data') === false, 'مسار برود مرفوض');
console.log('\nharness-tmp-refusal: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
