'use strict';
// test/UI-267.test.js — بند UI-267: زرار «بحث» مكرر مرتين لنفس العملية، وزرار «كشف» أصغر من مساحة اللمس.
// قبل: صفحة خصوصية الأطراف كان فيها «بحث» في الهيدر و«بحث» تاني جنب الخانة (نفس search)،
// وزرار «كشف» كان padding:1px 8px وfont-size:11px — أصغر بكتير من 44px.
// بعد: زرار بحث واحد جنب الخانة، و«كشف» مساحة لمس 44×44 وليبل للقارئ الشاشي.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const btns = (S.match(/onclick: search \}, 'بحث'\)/g) || []).length;
ok(btns === 1, 'UI-267: زرار «بحث» واحد بس لنفس العملية', String(btns));
ok(!/h\('h2', \{\}, 'خصوصية الأطراف'\), h\('span', \{ class: 'sp' \}\), h\('button', \{ class: 'btn sm', onclick: search \}/.test(S), 'UI-267: الزرار المكرر اتشال من الهيدر');

const i = S.indexOf("onclick: () => reveal(row.code, field, label, td) }, 'كشف'");
ok(i > 0, 'UI-267: زرار «كشف» موجود');
const line = S.slice(S.lastIndexOf('\n', i) + 1, S.indexOf('\n', i));
ok(/min-height:44px/.test(line), 'UI-267: ارتفاع مساحة اللمس ٤٤px', line.slice(0, 90));
ok(/min-width:44px/.test(line), 'UI-267: عرض مساحة اللمس ٤٤px');
ok(!/font-size:11px/.test(line), 'UI-267: الخط مش ١١px');
ok(!/padding:1px/.test(line), 'UI-267: الحشو مش ١px');
ok(/aria-label': 'كشف ' \+ label/.test(line), 'UI-267: ليبل للقارئ الشاشي فيه اسم الحقل');

console.log((fail ? 'FAIL' : 'OK') + ' UI-267 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
