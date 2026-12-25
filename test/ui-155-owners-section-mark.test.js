'use strict';
// test/ui-155-owners-section-mark.test.js — UI-155
// العيب: قايمة «الملاك تحت وكالتك» كانت بتظهر في «الرئيسية» مش في «ملاك» لأن عنوانها مش في AG_SEC_MARK.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('const AG_SEC_MARK = ');
const j = SRC.indexOf('];', i);
const def = i > 0 ? SRC.slice(i, j + 2) : '';
ok(def.length > 20, 'AG_SEC_MARK موجودة');
ok(/الملاك تحت وكالتك/.test(def), 'عنوان «الملاك تحت وكالتك» اتضاف للماركر');
ok(/'owners', \[[^\]]*الملاك تحت وكالتك/.test(def), 'متسجّل تحت قسم «ملاك»');
ok(/الملاك تحت وكالتك/.test(SRC), 'العنوان لسه زي ما هو في الشاشة');
console.log('\nui-155: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
