'use strict';
// ITEM: LOGIN-NEXT — بعد الدخول لازم يبدأ بـ?next الداخلي (/app/staff/)، ويتجاهل أي تحويل خارجي.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = APP.indexOf('function dzLoginNext(');
ok(i > 0, 'dzLoginNext موجودة');
const seg = APP.slice(i, i + 500);
ok(/URLSearchParams\(location\.search\)\.get\('next'\)/.test(seg), 'بتقرا next من الـquery');
ok(/\/\^\\\/\(\?!\\\/\)\//.test(seg), 'بترفض // (تحويل خارجي)');
ok(/nx\.indexOf\('\/app\/'\) === 0/.test(seg), 'مقصورة على /app/');
ok(/location\.href = nx/.test(seg), 'بتعمل التحويل');
ok(/await boot\(\); dzLoginNext\(\);/.test(APP), 'بتتنادى بعد الدخول الناجح');

console.log('\nlogin-next: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
