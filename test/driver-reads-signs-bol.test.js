'use strict';
// test/driver-reads-signs-bol.test.js — BOL-DRIVER (٢٩ ديسمبر ٢٠٢٦، أمر محمد)
// السواق يقرا بوليصة نقلته ويوقّعها من حسابه، على نسخة «السائق».
const fs = require('node:fs'), path = require('node:path');
const D = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
const B = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(/if \(p\[1\] === 'bol' && method === 'GET' && p\[2\] !== 'print'\)/.test(D), 'BOL-DRIVER: مسار قراءة البوليصة موجود');
ok(/print_url: '\/api\/driver\/bol\/print\?code='/.test(D), 'BOL-DRIVER: القراءة بترجّع رابط نسخة السائق');
ok(/signed: sigs, can_sign: sigs\.length === 0/.test(D), 'BOL-DRIVER: القراءة بترجّع حالة توقيع السواق');
ok(/if \(p\[1\] === 'bol' && p\[2\] === 'sign' && method === 'POST'\)/.test(D), 'BOL-DRIVER: مسار التوقيع موجود');
ok(/BOL\.sign\(b\.id, \{ role: 'driver', signerName: nm, method: 'تطبيق السواق' \}, u\.username\)/.test(D), 'BOL-DRIVER: التوقيع بيتسجل بدور driver ومن تطبيق السواق');
ok(/BOL\.printHtml\(Object\.assign\(\{\}, full, \{ signatures: full\.signatures \|\| \[\] \}\), 'driver'/.test(D), 'BOL-DRIVER: الطباعة بنسخة «السائق»');
const own = (D.match(/const o = ops\.find\(\(x2\) => x2\.code === code\); if \(!o\) throw nf\('الرحلة غير موجودة'\);/g) || []).length;
ok(own >= 3, 'BOL-DRIVER: التلاتة بيتأكدوا إن الرحلة بتاعة السواق', own);
ok(/\['shipper', 'driver', 'receiver', 'delegate'\]\.includes\(role\)/.test(B), 'BOL-DRIVER: bol.sign بيقبل دور driver');
ok(/driver:    \{ n: 6/.test(B), 'BOL-DRIVER: نسخة السائق معرّفة في COPIES');

console.log('\ndriver-reads-signs-bol: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
