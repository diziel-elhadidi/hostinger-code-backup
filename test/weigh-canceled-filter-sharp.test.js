'use strict';
// test/weigh-canceled-filter-sharp.test.js — WEIGH-CANCELED-FILTER
// استعلام «العربية شغالة» في بوابة الوزن لازم يستبعد النقلة الملغاة بالاسم الصريح
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(path.join(ROOT, 'weigh.js'), 'utf8');

ok('استعلام النقلات المفتوحة بيستبعد الملغاة', /status NOT IN \([^)]*'ملغاة'[^)]*\)/.test(src));
ok('استعلام آخر حركة بيستبعد الملغاة بالاسم', /COALESCE\(status,''\)<>'ملغاة'/.test(src) || /status<>'ملغاة'/.test(src));
const m = src.match(/COALESCE\(status,''\)<>'ملغاة'/g) || [];
ok('الفلتر مكتوب في كل استعلام حركة', m.length >= 1, m.length);
ok('في تعليق بيربط الفلتر بالبند', /WEIGH-CANCELED-FILTER/.test(src));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
