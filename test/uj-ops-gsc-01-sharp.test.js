'use strict';
// test/uj-ops-gsc-01-sharp.test.js — UJ-OPS-GSC-01
// تحقق ملكية Search Console بملف التحقق على الجذر: google-site-verification: google9742a9a999cd1d0b.html
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const F = 'public/google9742a9a999cd1d0b.html';
const p = path.join(ROOT, F);
ok('ملف التحقق موجود على المسار ' + F, fs.existsSync(p));
const s = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
ok('محتواه بصيغة جوجل', /^google-site-verification:\s*google9742a9a999cd1d0b\.html/.test(s.trim()), JSON.stringify(s.slice(0, 80)));
ok('اسم الملف مطابق للمعرّف اللي جوه', s.includes(path.basename(F).replace('.html', '')));
const html = fs.readdirSync(path.join(ROOT, 'public')).filter((f) => /^google.*\.html$/.test(f));
ok('مفيش ملف تحقق مكرر بمعرّف تاني', html.length === 1, html.join(','));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
