'use strict';
// test/ui-297.test.js — بند UI-297: مودال النظام مالوش role=dialog ولا Escape ولا رجوع فوكس،
// ونافذة اختيار النقطة بتطلب دوسة زيادة لو الخريطة ما اتحركتش.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const m = /function modal\(title, body, actions, width\) \{([\s\S]*?)\n\}/.exec(APP);
ok(!!m, 'UI-297: modal() موجودة');
const body = m ? m[1] : '';
ok(/role: 'dialog'/.test(body), 'UI-297: المودال role=dialog');
ok(/'aria-modal': 'true'/.test(body), 'UI-297: المودال aria-modal');
ok(/'aria-label': String\(title/.test(body), 'UI-297: المودال عنده aria-label بعنوانه');
ok(/_esc = \(ev\) => \{ if \(ev\.key === 'Escape'\)/.test(body), 'UI-297: Escape بيقفل النافذة');
ok(/document\.addEventListener\('keydown', modalEl\._esc\)/.test(body), 'UI-297: المستمع بيتسجل');
const co = /function closeOverlay\(\) \{([\s\S]*?)\n\}/.exec(APP);
ok(!!co && /document\.removeEventListener\('keydown', modalEl\._esc\)/.test(co[1]), 'UI-297: المستمع بيتشال عند القفل');
ok(!!co && /pf\.focus\(\)/.test(co[1]), 'UI-297: الفوكس بيرجع لمكانه');
ok(/const _prevFocus = document\.activeElement/.test(body), 'UI-297: بيحفظ مكان الفوكس قبل الفتح');
ok(/_f\.focus\(\)/.test(body), 'UI-297: الفوكس بيدخل أول خانة في النافذة');
ok(!/حرّك الخريطة أو ابحث أولًا لتحديد النقطة/.test(APP), 'UI-297: نافذة النقطة مبقاش فيها منع بدون داعي');
ok(/const _c = map\.getCenter\(\); setPt\(_c\.lat, _c\.lng\);/.test(APP), 'UI-297: الدبوس في نص الخريطة بيتاخد تلقائي');
console.log((fail ? 'FAIL' : 'OK') + ' ui-297 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
