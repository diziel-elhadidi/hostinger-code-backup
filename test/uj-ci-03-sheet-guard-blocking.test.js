'use strict';
// test/uj-ci-03-sheet-guard-blocking.test.js — 2026-12-22 · UJ-CI-03
//
// القاعدة الحرفية من محمد: «أي رقم في الشيت لازم وراه أمر اشتغل وطلع نتيجة» و«ولو حصل مشكلة يضرب الكود».
// العيب: خطوة حارس الشيت في الـCI كانت تحذيرية (continue-on-error + exit 0)، فصف دليله غلط
// كان بيعدّي والبناء يفضل أخضر.
// الإصلاح: الخطوة مانعة (--strict)، وبتطلع رسالة عربي فيها السبب، والبوابة المحلية زيها.
//
// بيفشل على الكود القديم (continue-on-error + --strict مش موجود) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

const wf = read('.github/workflows/sheet-guard.yml');
ok(wf.length > 0, 'ملف الـworkflow موجود');
ok(!/continue-on-error/.test(wf), 'مفيش continue-on-error — الخطوة مانعة');
ok(/--strict/.test(wf), 'بيتنادى بـ--strict (بيفشل البناء عند أي صف دليله غلط)');
ok(/if \[ "\$rc" -ne 0 \]; then/.test(wf), 'بيرفع كود الخروج الحقيقي مش صفر');
ok(/::error title=حارس الشيت::/.test(wf), 'رسالة الفشل annotation فيها السبب');
ok(/البناء واقف/.test(wf) && /دليله مش موجود|التيست بتاعه فاشل/.test(wf), 'الرسالة بتقول السبب بالعربي');
ok(/مفيش مفتاح/.test(wf) && /الحارس محجوب/.test(wf), 'حالة «مفيش مفتاح» لسه موثّقة (محجوب مش بايت)');
ok(!/echo "حارس الشيت خلص \(تحذيري/.test(wf), 'مفيش سطر بيقول «تحذيري» بعد الفحص');

// البوابة المحلية كمان بتمنع
const gate = read('scripts/predeploy-gate.sh');
ok(/guard\.mjs --strict/.test(gate), 'بوابة ما قبل النشر بتنادي الحارس بـ--strict');

// الحارس نفسه بيدعم --strict
const guard = read('tools/sheet-guard/guard.mjs');
ok(/AR\.strict && failures\.length\) process\.exit\(1\)/.test(guard), 'guard.mjs بيخرج 1 في وضع --strict');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
