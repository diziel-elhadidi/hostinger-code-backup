'use strict';
// UI-129 (٣٠/١٢/٢٠٢٦): البوليصة لازم تطبع اسم المستلم ورقمه في قسم «تسليم البضاعة» (bol.js:1098).
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const B = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/secs\.push\(section\(N\(\), 'تسليم البضاعة'/.test(B), '١) قسم «تسليم البضاعة» موجود في البوليصة');
ok(/'المستلم', `<b>\$\{esc\(\(P\.receiver && P\.receiver\.name\) \|\| '—'\)\}<\/b>/.test(B), '٢) اسم المستلم مطبوع (منظّف بـesc)');
ok(/P\.receiver\.phone\) \? ' · '/.test(B), '٣) رقم المستلم مطبوع جنب الاسم');
ok(/BOL-RECEIVER-REQ/.test(B), '٤) الاسم والرقم إجباريين قبل إصدار البوليصة');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
