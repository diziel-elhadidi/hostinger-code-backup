'use strict';
// test/ui-164-duplicate-banner.test.js — UI-164
// العيب: بانر «المورد اعتذر» كان مكرر مرتين ورا بعض في نفس الشاشة بصياغتين («الذي» و«اللي»).
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const a = (SRC.match(/s\.offers_gone \? h\('a'/g) || []).length;
ok(!/المورد اللي اخترت عرضه اعتذر/.test(SRC), 'الصياغة التانية («اللي») اتشالت');
ok(a <= 2, 'بانر الاعتذار مش مكرر في نفس الشاشة', a);
ok(/المورد الذي اخترت عرضه اعتذر/.test(SRC), 'الصياغة الأساسية لسه موجودة');
console.log('\nui-164: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
