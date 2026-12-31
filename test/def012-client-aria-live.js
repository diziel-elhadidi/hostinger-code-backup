'use strict';
// DEF-012 — aria-live في شاشات العميل (UI-CLIENT-A11Y-002): «٠ عنصر aria-live — مفيش إعلان تغيير حالة».
// اللي اتعمل هنا: شاشات العميل اللي كودها جوه الريبو (خط زمني · غرفتي · مستنداتي) بقى فيها مناطق
// role="status" aria-live="polite" على النص اللي بيتغيّر بعد التحميل.
// اللي مش جوه الريبو: تطبيق العميل /app/client/ — Flutter مبني (main.dart.js) ومفيش مصدر Dart في الريبو،
// فالتعديل جواه محتاج بيلد من مستودع التطبيق. التيست بيسجّل ده صريح بدل ما يدّعي إنه اتصلح.
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-012 — إعلان تغيير الحالة في شاشات العميل');

// ١) الخط الزمني للعميل: دالة نقية — بنختبر المخرجات نفسها
const TC = require('../public/track-client.js');
const html = TC.render({ code: 'OP-2026-0001', status: 'في الطريق', current: 'load', stages: [{ key: 'created', at: '2026-12-31T09:00:00Z' }] });
ok('سطر الحالة في الخط الزمني منطقة إعلان', /class="tl-sub" role="status" aria-live="polite"/.test(html), html.slice(0, 160));
ok('الخط الزمني لسه بيرندر الحالة والمراحل', /في الطريق/.test(html) && /مراحل/.test(html));

// ٢) المستندات: رسالة الخطأ
const cd = fs.readFileSync(path.join(ROOT, 'public', 'clientdocs.js'), 'utf8');
ok('رسالة خطأ المستندات معلنة', /h\('div', \{ class: 'err', role: 'status', 'aria-live': 'polite' \}\)/.test(cd));

// ٣) غرفتي: حالة الرحلة على الكارت
const cr = fs.readFileSync(path.join(ROOT, 'public', 'clientroom.js'), 'utf8');
ok('حالة الرحلة في غرفتي معلنة', /class: 'rv-card-top', role: 'status', 'aria-live': 'polite'/.test(cr));

// ٤) نطاق: تطبيق /app/client/ مش في الريبو
const rootFiles = fs.readdirSync(ROOT);
const dartSrc = rootFiles.filter((f) => f === 'client' || f === 'app');
ok('مفيش مصدر Dart للتطبيق في الريبو (بيلد من مستودع التطبيق)', dartSrc.length === 0, dartSrc);
ok('تطبيق العميل مبني وجاهز في public/app/client', fs.existsSync(path.join(ROOT, 'public', 'app', 'client', 'main.dart.js')));

// ٥) ما اتلمستش صفحات الموظف
ok('صفحات الموظف فيها aria-live أصلاً (مالهاش علاقة)', fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8').includes('aria-live'));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
