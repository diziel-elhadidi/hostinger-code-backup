'use strict';
// ============================================================================
// test/test-env-dir-naming.test.cjs — TEST-ENV-DIR-NAMING
//   العيب: مجلدات الاختبار اللي mkdtemp بتعملها في الهوم (dz-test-*) كانت بتتعامل زي مسار برود
//   أو كانت مقبولة بأي شكل — التوسيع كان واسع زيادة. المطلوب: الاسم الرسمي **مباشرة جوه الهوم** بس،
//   و`~/work/dz-test-*` و`<prod>/dz-test-*` مرفوضين.
//   الإصلاح: 1528270. الدليل: على 7ed63bef بيفشل، على 1528270 بيعدي.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const E = require('../envguard');
const home = fs.realpathSync(os.homedir());
const tmp = fs.realpathSync(os.tmpdir());

// مجلد اختبار مباشرة جوه الهوم
const d1 = fs.mkdtempSync(path.join(home, 'dz-test-'));
// مجلد بنفس الاسم بس جوه ~/work — لازم يفضل مرفوض
const work = path.join(home, 'work'); try { fs.mkdirSync(work, { recursive: true }); } catch (e) {}
const d2 = fs.mkdtempSync(path.join(work, 'dz-test-'));
// وتحت /tmp بالاسم الرسمي + علامة .drill
const d3 = fs.mkdtempSync(path.join(tmp, 'dz-test-')); fs.writeFileSync(path.join(d3, '.drill'), '');

ok(E.isDrillDir(d1) === true, 'TEST-ENV-DIR-NAMING: dz-test-* مباشرة جوه الهوم = مجلد اختبار', E.isDrillDir(d1));
ok(E.isDrillDir(d2) === false, 'TEST-ENV-DIR-NAMING: ~/work/dz-test-* مرفوض (مش مباشرة جوه الهوم)', E.isDrillDir(d2));
ok(E.isDrillDir(d3) === true, 'TEST-ENV-DIR-NAMING: dz-test-* تحت /tmp مع .drill = مجلد اختبار', E.isDrillDir(d3));
ok(E.isDrillDir(path.join(home, 'not-a-test')) === false, 'TEST-ENV-DIR-NAMING: اسم مش رسمي مرفوض', null);

for (const d of [d1, d2, d3]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} }
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
