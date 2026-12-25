'use strict';
// test/uj-pay-02-3-reminder-tiers.test.js — UJ-PAY-02-3 (مهل التصعيد) — إثبات اللي موجود، **مفيش رقم جديد**
//   الدرجات موجودة أصلًا في payremind.js (٣/٧/١٥/٣٠ يوم متأخر) + درجات ما قبل الميعاد (٧/٣/١).
//   التيست بيثبت: الدرجات دي هي الافتراضي، والدرجة بتتحدد بأعلى عتبة وصلها المستند، والقوالب مكتوبة
//   بالعربي والإنجليزي لكل درجة. مفيش أي تعديل على الأرقام ولا على القواعد.
//   node test/uj-pay-02-3-reminder-tiers.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.P23_DIR || path.join(require('node:os').homedir(), '.dz-test-p023');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const PR = require('../payremind');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const t = PR.tiers();
ok(Array.isArray(t) && t.length === 4 && t.join(',') === '3,7,15,30', 'UJ-PAY-02-3: درجات التصعيد الافتراضية ٣/٧/١٥/٣٠ يوم متأخر (من الإعدادات)', JSON.stringify(t));
ok(PR.tierFor(2) === null, 'UJ-PAY-02-3: متأخر يومين → لسه مفيش درجة', String(PR.tierFor(2)));
ok(PR.tierFor(3) === 3, 'UJ-PAY-02-3: متأخر ٣ أيام → الدرجة الأولى', String(PR.tierFor(3)));
ok(PR.tierFor(10) === 7, 'UJ-PAY-02-3: متأخر ١٠ أيام → أعلى عتبة وصلها (٧) مش ٣ تاني', String(PR.tierFor(10)));
ok(PR.tierFor(40) === 30, 'UJ-PAY-02-3: متأخر ٤٠ يوم → آخر درجة (٣٠)', String(PR.tierFor(40)));

const _src0 = fs.readFileSync(path.join(__dirname, '..', 'payremind.js'), 'utf8');
ok(/const TIERS_BEFORE_DEFAULT = \[7, 3, 1\]/.test(_src0), 'UJ-PAY-02-3: درجات ما قبل الميعاد (٧/٣/١) موجودة في الكود', 'مش موجودة');
ok(/function tierBeforeFor\(daysLeft, list\)/.test(_src0), 'UJ-PAY-02-3: اختيار درجة ما قبل الميعاد له دالة واحدة', 'مش موجودة');

for (const k of [3, 7, 15, 30]) {
  const tp = PR.TEMPLATES[k];
  ok(!!tp && !!tp.ar && !!tp.en, 'UJ-PAY-02-3: قالب مكتوب (عربي + إنجليزي) للدرجة ' + k, JSON.stringify(tp && Object.keys(tp)));
}

const src = fs.readFileSync(path.join(__dirname, '..', 'payremind.js'), 'utf8');
ok(/const TIERS_DEFAULT = \[3, 7, 15, 30\]/.test(src), 'UJ-PAY-02-3: الأرقام من مصدر واحد في الكود (مفيش نسخة تانية)', 'مش موجود');
ok(/payremind && s\.payremind\.tiers/.test(src), 'UJ-PAY-02-3: الدرجات قابلة للتعديل من الإعدادات مش مكتوبة في الواجهة', 'مش موجود');

console.log('\nuj-pay-02-3: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
