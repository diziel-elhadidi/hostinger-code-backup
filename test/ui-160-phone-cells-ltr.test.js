'use strict';
// test/ui-160-phone-cells-ltr.test.js — UI-160
// العيب: خلية الموبايل في «السائقين» ونتائج البحث من غير dir=ltr، فالرقم بيتقلب مع النص العربي.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('function cell(ent, f, v, row) {');
const j = SRC.indexOf('\n}', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 200, 'دالة خلية الجدول موجودة');
ok(/dir: 'ltr'/.test(fn), 'الخلية بتحدد اتجاه ltr للأرقام');
ok(/phone|mobile|tel/i.test(fn), 'بتتعرف على خانات الموبايل');
ok(/unicode-bidi/.test(fn), 'معزولة اتجاهياً عن النص العربي');
console.log('\nui-160: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
