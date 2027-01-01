'use strict';
// test/envguard-ci.test.js — استثناء الـCI في envguard: مسار الـrunner بالحرف بس، ومفيش أي أثر على الاستضافة.
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const EG = require('../envguard');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' :: ' + extra : '')); } };

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-ci-root-'));
// 2026-12-19 (أمر main): الاستثناء بقى بنفس قاعدة الدريل — الاسم dz-test-* + .drill. الاسم القديم
// restore-drill-ci كان بيتقبل بالقاعدة المضيّقة الجديدة بس على الاستضافة (جذر الدريل)، مش في الـCI.
const ciData = path.join(tmpRoot, 'dz-test-ci');
fs.mkdirSync(ciData, { recursive: true });
fs.writeFileSync(path.join(ciData, '.drill'), '');
fs.writeFileSync(path.join(ciData, 'app.db'), '');

process.env.DZ_ENVGUARD_CI = '1';
process.env.RUNNER_TEMP = tmpRoot;
process.env.GITHUB_WORKSPACE = tmpRoot;

// ١) مسار runner + بيانات جوه RUNNER_TEMP → مسموح
const good = EG.check({ dataDir: ciData, codeDir: '/home/runner/work/repo/repo' });
ok('CI: مسار runner + بيانات جوه RUNNER_TEMP مسموح', good.ok === true && good.ci === true, JSON.stringify(good.problems));

// ١ب) مسار runner + بيانات جوه RUNNER_TEMP **بس مش دريل** (مفيش .drill/اسم غلط) → مرفوض
const notDrill = path.join(tmpRoot, 'plain-dir');
fs.mkdirSync(notDrill, { recursive: true });
const nd = EG.check({ dataDir: notDrill, codeDir: '/home/runner/work/repo/repo' });
ok('CI: مجلد جوه RUNNER_TEMP مش دريل مرفوض', nd.ok !== true, JSON.stringify(nd.problems));

// ٢) مسار الاستضافة مع نفس المتغيّر → مرفوض
const bad = EG.check({ dataDir: '/home/u203575446/domains/test.diziel.app/ops-data', codeDir: '/home/u203575446/domains/test.diziel.app/nodejs' });
ok('CI: مسار الاستضافة مع DZ_ENVGUARD_CI=1 مرفوض', bad.ok !== true, JSON.stringify(bad.problems));
ok('CI: الرفض مكتوب في الأسباب', (bad.problems || []).some((p) => /استثناء CI اتطلب بره الـrunner/.test(p)), JSON.stringify(bad.problems));

// ٣) مسار runner بس البيانات بره الـroots → مرفوض
const bad2 = EG.check({ dataDir: '/home/u203575446/domains/test.diziel.app/ops-data', codeDir: '/home/runner/work/repo/repo' });
ok('CI: كود runner وبيانات بره الجذور مرفوض', bad2.ok !== true, JSON.stringify(bad2.problems));

// ٤) من غير المتغيّر → سلوك الحارس الأصلي زي ما هو
delete process.env.DZ_ENVGUARD_CI;
const plain = EG.check({ dataDir: ciData, codeDir: '/home/runner/work/repo/repo' });
ok('بدون المتغيّر: مسار runner مرفوض زي الأصل', plain.ok !== true, JSON.stringify(plain.problems));

try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) {}

console.log('');
console.log((fail ? 'FAIL' : 'OK') + ' — envguard CI: ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
