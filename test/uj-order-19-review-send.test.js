'use strict';
// test/uj-order-19-review-send.test.js — 2026-12-22 · UJ-ORDER-19
// «المراجعة والإرسال»: سطر «ناقص: …» أو «كل ما نحتاجه مكتمل»، وسطر السعر، وزر «إرسال الطلب».
const fs = require('node:fs'); const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const review = (() => { const i = app.indexOf('const buildReview = () =>'); const j = app.indexOf('const render = () =>', i); return i < 0 ? '' : app.slice(i, j > i ? j : i + 4000); })();
ok(review.length > 300, 'buildReview موجودة');
ok(review.indexOf('كل ما نحتاجه مكتمل') > 0, 'سطر «كل ما نحتاجه مكتمل»');
ok(review.indexOf("'ناقص: '") > 0, 'سطر «ناقص: …» بالقايمة');
ok(review.indexOf('_missAll') > 0 && review.indexOf('validate(1)') > 0 && review.indexOf('validate(2)') > 0, 'الناقص محسوب من نفس تحقق الخطوتين');
ok(review.indexOf("['السعر الاسترشادي'") > 0, 'سطر السعر في المراجعة');
ok(review.indexOf('priceRange') > 0 && review.indexOf('priceHint') > 0, 'سطر السعر بيعرض النطاق أو الرقم');
ok(app.indexOf("else btns.push(h('button', { class: 'btn', onclick: send }, 'إرسال الطلب'));") > 0, 'زر آخر خطوة اسمه «إرسال الطلب»');
ok(app.indexOf("'ابدأ الطلب'") < 0, 'الاسم القديم «ابدأ الطلب» اتشال');
console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
