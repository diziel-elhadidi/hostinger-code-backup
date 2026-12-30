'use strict';
// test/ui-034.test.js — بند UI-034: بوابة الموافقة القانونية ما تتقفلش، وبترجع تظهر لما تلزم.
//
// العيب القديم (public/app.js):
//   ١) modal() مكانش بيرجّع العنصر، فسطر شيل زرار الإغلاق في legalGate ما كانش بيعمل حاجة —
//      و«إغلاق» كان موجود دايمًا، فالبوابة الإجبارية تتقفل عادي.
//   ٢) DZ_LEGAL_SHOWN كان بيتقفل من أول ظهور، فلما البوابة تتشال كل الطلبات تفضل تفشل
//      بأخطاء need_legal من غير أي بوابة ترجع لحد ما الصفحة تتحمّل من جديد.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) modal بترجّع العنصر
const mStart = APP.indexOf('function modal(title, body, actions, width) {');
ok(mStart > 0, 'UI-034: modal موجودة');
const mBody = (() => {
  if (mStart < 0) return '';
  const open = APP.indexOf('{', mStart);
  let depth = 0, end = -1;
  for (let k = open; k < APP.length; k++) { const c = APP[k]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { end = k + 1; break; } } }
  return APP.slice(mStart, end);
})();
ok(/return modalEl;/.test(mBody), 'UI-034: modal() بترجّع العنصر');

// ٢) البوابة: مفيش فلاج بيمنع رجوعها — الحكم على وجودها في الصفحة
const gStart = APP.indexOf('function legalGate(pending) {');
ok(gStart > 0, 'UI-034: legalGate موجودة');
const gBody = (() => {
  if (gStart < 0) return '';
  const open = APP.indexOf('{', gStart);
  let depth = 0, end = -1;
  for (let k = open; k < APP.length; k++) { const c = APP[k]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { end = k + 1; break; } } }
  return APP.slice(gStart, end);
})();
ok(/document\.querySelector\('\.overlay\.dz-legal-gate'\)/.test(gBody), 'UI-034: الحكم على وجود البوابة في الصفحة');
ok(!/DZ_LEGAL_SHOWN = true/.test(gBody), 'UI-034: مفيش فلاج بيتقفل من أول ظهور');
ok(!/DZ_LEGAL_SHOWN = true/.test(APP), 'UI-034: الفلاج اتشال من الملف كله');
ok(/box\.classList\.add\('dz-legal-gate'\)/.test(gBody), 'UI-034: البوابة بتتعلّم عشان تتعرّف');
ok(/querySelectorAll\('\.modal-x, \.close'\)\.forEach\(\(x\) => x\.remove\(\)\)/.test(gBody), 'UI-034: زرار الإغلاق بيتشال فعلاً');
ok(/box\.onmousedown = null/.test(gBody), 'UI-034: الضغط برّه البوابة ما بيقفلهاش');

console.log((fail ? 'FAIL' : 'OK') + ' ui-034 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
