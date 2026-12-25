'use strict';
// test/ui-239-proof-url-scheme.test.js — UI-239
// العيب: رابط الإثبات (proof_url) كان بيتحط في href زي ما هو، فممكن يبقى javascript: وبيتنفذ عند الضغط.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const DEC = fs.readFileSync(path.join(ROOT, 'public', 'declog.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(/const dzSafeHref = /.test(APP), 'دالة تنضيف الروابط موجودة في app.js');
ok(/dzSafeHref\(r\.proof_url\)/.test(APP), 'رابط الإثبات في الشاشة بيمر على التنضيف');
ok(!/href: String\(r\.proof_url\)\.trim\(\)/.test(APP), 'مفيش href خام لرابط الإثبات');
ok(/dzSafeHref/.test(DEC), 'declog.js كمان بينضف الرابط');
const i = APP.indexOf('const dzSafeHref = ');
const body = i > 0 ? APP.slice(i, i + 260) : '';
ok(/https\?/.test(body), 'بيسمح بـhttp/https بس');
console.log('\nui-239: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
