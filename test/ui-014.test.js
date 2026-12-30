'use strict';
// test/ui-014.test.js — UI-014
// العيب: حلقة مقفولة — POD ممنوع قبل «تم التسليم»، و«تم التسليم» ممنوع قبل POD (stages.js:129).
// بنشغّل podOk نفسها على الحالات الحقيقية بدل ما نقرا نص الكود.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

const early = SRC.match(/const POD_EARLY = \[([^\]]*)\]/);
const def = SRC.match(/const podOk = \(o\) => (.+?);/);
ok(!!early && !!def, 'لقينا تعريف podOk وقايمة المراحل المسموح فيها');
const POD_EARLY = eval('[' + (early ? early[1] : '') + ']');
const FIN_OP = new Set(['تم التسليم', 'مقفلة مالياً']);
const podOk = new Function('o', 'POD_EARLY', 'FIN_OP', 'K', 'return ' + def[1] + ';');
const K = { FIN_OP };

ok(podOk({ status: 'في الطريق', _settled: 0 }, POD_EARLY, FIN_OP, K) === true, 'السواق يقدر يرفع POD والرحلة «في الطريق» (قبل التسليم)');
ok(podOk({ status: 'تم التحميل', _settled: 0 }, POD_EARLY, FIN_OP, K) === true, 'يقدر يرفع POD والرحلة «تم التحميل»');
ok(podOk({ status: 'تم التسليم', _settled: 0 }, POD_EARLY, FIN_OP, K) === true, 'لسه يقدر بعد التسليم (السلوك القديم محفوظ)');
ok(podOk({ status: 'تم التسليم', _settled: 1 }, POD_EARLY, FIN_OP, K) === false, 'مفيش رفع بعد قفل حساب الرحلة');
ok(podOk({ status: 'جاري التنفيذ', _settled: 0 }, POD_EARLY, FIN_OP, K) === false, 'مفيش POD قبل ما تتحرك');
ok(podOk({ status: 'ملغاة', _settled: 0 }, POD_EARLY, FIN_OP, K) === false, 'مفيش POD على رحلة ملغاة');
// الحلقة اتقفلت: البوابة اللي بتمنع «تم التسليم» من غير POD لسه موجودة
const ST = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
ok(/تسجيل «تم التسليم» محتاج إثبات تسليم/.test(ST), 'بوابة POD قبل «تم التسليم» لسه شغالة — عشان كده لازم الرفع يبقى متاح قبلها');

console.log('\nui-014: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
