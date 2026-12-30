'use strict';
// test/ui-234-savefilter-buttons-conditional.test.js — UI-234
// العيب: «حفظ الفلتر» و«حفظ ومشاركة» كانوا ظاهرين دايماً حتى لو مفيش أي فلتر مطبّق.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf("h('button', { class: 'btn ghost', onclick: saveF(false) }, 'حفظ الفلتر')");
const block = i > 0 ? SRC.slice(SRC.lastIndexOf('return h(', i), i + 300) : '';
ok(i > 0, 'زرار حفظ الفلتر موجود');
ok(/listHasFilter\(ui\)/.test(block), 'ظهور الأزرار مشروط بوجود فلتر فعلي');
ok(/\.\.\.\(listHasFilter\(ui\) \?/.test(block), 'الأزرار بتتحقن شرطياً');
console.log('\nui-234: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
