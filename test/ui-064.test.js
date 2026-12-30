'use strict';
// test/ui-064.test.js — بند UI-064: فشل تحميل القايمة مش «لا توجد بيانات بعد».
//
// العيب القديم في pageEntity → view() (public/app.js): فرع الموبايل كان بيعرض
// «تعذر تحميل البيانات + إعادة المحاولة» لما pageData.err موجود، لكن فرع الكمبيوتر كان
// بيتخطى pageData.err خالص وبيعرض «لا توجد بيانات بعد — الشاشة تعمل ولا يوجد أي سجل» كأن الجدول فاضي.
// الإصلاح: عقدة خطأ واحدة (loadErrNode) وعقدة فاضي واحدة (emptyNote) بيستخدموا الاتنين في الفرعين.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = APP.indexOf('function view() {');
ok(start > 0, 'UI-064: view() موجودة');
let body = '';
if (start > 0) {
  const open = APP.indexOf('{', start);
  let depth = 0, end = -1;
  for (let k = open; k < APP.length; k++) {
    const ch = APP[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (!depth) { end = k + 1; break; } }
  }
  body = APP.slice(start, end);
}
ok(body.length > 2000, 'UI-064: جسم view() اتقرأ', body.length);

ok(/const loadErrNode = pageData\.err \?/.test(body), 'UI-064: عقدة خطأ واحدة مبنية على pageData.err');
ok(/تعذر تحميل البيانات — /.test(body), 'UI-064: رسالة «تعذر تحميل البيانات»');
ok(/const emptyNote = h\('p'/.test(body), 'UI-064: عقدة «لا توجد بيانات» واحدة');

// الفرعين (موبايل + كمبيوتر) لازم يستخدموا الاتنين
const uses = (body.match(/loadErrNode \|\| \(!all\.length \? emptyNote : null\)/g) || []).length;
ok(uses === 2, 'UI-064: فرع الموبايل وفرع الكمبيوتر بيستخدموا نفس عقدة الخطأ وعقدة الفاضي', 'عدد: ' + uses);
// ومفيش فرع بيرجع «لا توجد بيانات» من غير ما يبص على الخطأ
ok(!/bulkBar, !all\.length \? h\('p'/.test(body), 'UI-064: مفيش فرع بيرسم «لا توجد بيانات» على طول');
ok(!/bulkBar, pageData\.err \?/.test(body), 'UI-064: مفيش نسخة مكررة من عقدة الخطأ جوّه فرع');
ok(/إعادة المحاولة/.test(body), 'UI-064: زرار «إعادة المحاولة» موجود');

console.log((fail ? 'FAIL' : 'OK') + ' ui-064 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
