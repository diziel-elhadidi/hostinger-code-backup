'use strict';
// test/uj-ops-ga-01-sharp.test.js — UJ-OPS-GA-01
// تاج Google Analytics (G-TKDJQDXMNY) موجود على الصفحات العامة اللي بتتقدّم لمحركات البحث
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const rd = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return null; } };

const ID = 'G-TKDJQDXMNY';
const pages = ['public/site-preview/index.html', 'public/site-preview-v1/index.html'];
for (const p of pages) {
  const s = rd(p);
  ok('الصفحة موجودة: ' + p, !!s);
  ok('التاج على ' + p, !!s && s.includes(ID));
  ok('سكربت gtag على ' + p, !!s && /googletagmanager\.com\/gtag\/js/.test(s));
}
const all = pages.map(rd).filter(Boolean).join('\n');
ok('معرّف القياس مكتوب في مكان واحد على الأقل', all.includes(ID));
ok('مفيش تاج مكرر بمعرّف تاني', (all.match(/G-[A-Z0-9]{8,}/g) || []).every((x) => x === ID), (all.match(/G-[A-Z0-9]{8,}/g) || []).join(','));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
