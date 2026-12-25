'use strict';
// test/ui-125-unit-price-optional.test.js — UI-125
// قرار محمد: سعر الوحدة مابقاش إجباري على العميل — «العميل يطلب وديزل تسعّر».
// المسار الافتراضي بقى «أطلب تسعير من الموردين»، والطلب بيتبعت من غير سعر.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(!/miss\.push\('سعر الوحدة'\)/.test(SRC), 'سعر الوحدة خرج من قايمة الإجباري');
ok(/if \(priceState === 'counter' && !\(\+counterIn\.value > 0\)\) miss\.push\('السعر المقترح'\)/.test(SRC), 'السعر المقترح إجباري بس لو العميل اختار «أقترح سعر»');
ok(/let priceState = 'needs_quotes'/.test(SRC), 'المسار الافتراضي «أطلب تسعير من الموردين»');
ok(/if \(priceState\) b\.pricing_state/.test(SRC), 'حالة السعر لسه بتتبعت للسيرفر');
console.log('\nui-125: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
