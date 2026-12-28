'use strict';
// UJ-DEP-27 — شريط البوابة المتوقفة.
// المتوقع: لما البوابة تبقى متوقفة، الشريط يوضّح إن الشرط لسه قايم بس مش بيمنع — مش يقول «مفيش شرط ديبوزيت».
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'movegate-ui.js'), 'utf8');
ok(/mode === 'off'/.test(src), 'فيه فرع للبوابة المتوقفة (mode=off)');
ok(!/مفيش شرط ديبوزيت/.test(src), 'الشريط مابيقولش «مفيش شرط ديبوزيت»', 'public/movegate-ui.js:84 — النص بيقول «بوابة الديبوزيت متوقفة — مفيش شرط ديبوزيت على النقلة دي، فمش هيمنع التحرك»');
ok(/الديبوزيت/.test(src), 'الشريط بيذكر الديبوزيت نفسه');
console.log((fail ? 'FAIL' : 'PASS') + ' uj-dep-27-banner ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
