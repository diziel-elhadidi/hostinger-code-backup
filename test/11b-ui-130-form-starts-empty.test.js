'use strict';
// test/11b-ui-130-form-starts-empty.test.js — UI-130 (دفعة ١١-ب) — حارس انحدار
// العيب الأصلي: «أول ما الفورم يفتح بيحط أول مكانين محفوظين كتحميل وتسليم من غير ما العميل يختار».
// الكود الحالي بيفتح فاضي — التيست ده بيثبت إن مفيش تحميل تلقائي لأماكن محفوظة، وإن الحفظ في «أماكني» بعد اختيار المستخدم بس.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iFrom = SRC.indexOf("const fromAddr = h('input', { placeholder: 'مثال: مخزن 6 أكتوبر — الجيزة' });");
const iTo = SRC.indexOf("const toAddr = h('input', { placeholder: 'مثال: ميناء الإسكندرية' });");
ok(iFrom > 0 && iTo > 0, 'خانات مكان التحميل والتسليم موجودة');
ok(!/const fromAddr = h\('input', \{[^}]*value:/.test(SRC), 'خانة التحميل مالهاش قيمة مبدئية');
ok(!/const toAddr = h\('input', \{[^}]*value:/.test(SRC), 'خانة التسليم مالهاش قيمة مبدئية');
ok(!/MYPLACES\.list\[0\]/.test(SRC), 'مفيش استخدام تلقائي لأول مكان محفوظ');
ok(!/pts\.from = MYPLACES/.test(SRC) && !/pts\.to = MYPLACES/.test(SRC), 'النقاط مابتتحطش من الأماكن المحفوظة أوتوماتيك');
ok(/placesSheet\('أماكني — '/.test(SRC), 'اختيار مكان محفوظ بيحصل بضغطة من المستخدم (زرار «اختار من أماكني»)');
// الحفظ في «أماكني» بيحصل من زرار صريح بعد ما النقطة تتحدد
ok(/احفظ المكان/.test(SRC), 'زرار «احفظ المكان» موجود (حفظ صريح مش تلقائي)');

console.log('\n11b-ui-130: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
