'use strict';
// SERVER-ERRCK-SCOPE — مسار الدخول الأول كان بينادي `errCk` وهو معرّف في المسار التاني بس.
//   errCk بيضيف كوكي الجهاز (didCk) على خطأ ٤٠٣؛ لو مش معرّف ⇒ ReferenceError ⇒ ٥٠٠ بدل ٤٠٣ واضح
//   على «الجهاز محظور» و«محتاج تحقق ثنائي».
//   الفحص: (١) صفر أسماء حرة في server.js، (٢) التعريف قبل أول استخدام في نفس الدالة.
const fs = require('node:fs'), path = require('node:path');
const A = require('../astscan.js');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const parsed = A.parse(src);
ok('٠) server.js بيتحلّل', parsed.ok === true, parsed.ok ? '' : String(parsed.error).slice(0, 60));
const free = parsed.ok ? A.freeNames(parsed.ast).map((x) => x.name) : ['<parse-fail>'];
ok('١) errCk مش اسم حر', !free.includes('errCk'), free.join(',') || 'نضيف');
const iDef = src.indexOf('const errCk = (e) =>');
const iUse = src.indexOf('errCk(new HttpErr(403');
ok('٢) التعريف قبل أول استخدام', iDef > 0 && iUse > iDef, 'def@' + iDef + ' use@' + iUse);
ok('٣) التعريف بيحافظ على كوكي الجهاز', /if \(didCk\) e\.ck = didCk/.test(src), 'didCk');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exitCode = fail ? 1 : 0;
