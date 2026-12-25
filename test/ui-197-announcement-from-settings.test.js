'use strict';
// test/ui-197-announcement-from-settings.test.js — UI-197
// العيب: نص الإعلان فوق الموقع ثابت في الكود وبينادي «أسعار شرائح» — عكس قرار عدم نشر أسعار.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(/announcement: *S\.announcement/.test(SRV), 'السيرفر بيرجّع announcement من الإعدادات');
const i = APP.indexOf('function annBar(pub) {');
const fn = i > 0 ? APP.slice(i, i + 900) : '';
ok(/pub && pub\.announcement/.test(fn), 'الشاشة بتقرا النص من الـpublic');
ok(!/أسعار شرائح النقل البري/.test(fn), 'النص الافتراضي مابقاش بيعلن أسعار/شرائح');
console.log('\nui-197: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
