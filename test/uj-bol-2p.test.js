'use strict';
// test/uj-bol-2p.test.js — بند UJ-BOL-2P: البوليصة بتطلع ٣ صفحات وصفحة ٢ فاضية.
// السبب: قسم الشروط جوه صفحة ٢، وقاعدة الطباعة `.sec{break-inside:avoid}` كانت بتمنعه يتكمّل بين
// الصفحات، فبيتدفع كتلة واحدة لصفحة ٣ ويسيب صفحة ٢ فاضية.
// بعد: قسم الشروط عليه sec-flow وبيكمّل بين الصفحات، وكل بند (.term) لسه مايتقطعش.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');

ok(/<div class="sec sec-flow"><div class="sec-h">الشروط وبنود الاتفاق/.test(S), 'UJ-BOL-2P: قسم الشروط عليه sec-flow');
ok(/\.sec-flow\{break-inside:auto;page-break-inside:auto\}/.test(S), 'UJ-BOL-2P: قاعدة الطباعة بتسمح بالتكملة بين الصفحات');
ok(/\.sec,table\.t,\.sigs,\.money,\.term\{break-inside:avoid\}/.test(S), 'UJ-BOL-2P: باقي الأقسام لسه break-inside:avoid');
ok(/\.term\{break-inside:avoid/.test(S), 'UJ-BOL-2P: كل بند شروط لوحده مايتقطعش');
ok(/\.terms\{column-count:1;column-gap:0\}/.test(S), 'UJ-BOL-2P: الشروط عمود واحد في الطباعة');
ok(/const page2 = `<div class="page"/.test(S), 'UJ-BOL-2P: صفحة ٢ موجودة');
const p2 = S.slice(S.indexOf('const page2 ='), S.indexOf('${footer(2)}'));
ok(/class="terms"/.test(p2), 'UJ-BOL-2P: الشروط جوه صفحة ٢ زي ما هي');
ok(/\.page:last-of-type\{break-after:auto/.test(S), 'UJ-BOL-2P: آخر صفحة مش بتولّد صفحة بيضا');

console.log((fail ? 'FAIL' : 'OK') + ' uj-bol-2p — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
