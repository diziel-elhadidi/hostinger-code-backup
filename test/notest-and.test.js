'use strict';
// test/notest-and.test.js — 2026-12-20 (أمر main): D.noTest() بترجّع " AND ...=0 " أو ''،
// فلو لزقتها في كويري وبعدها شرط بدون AND يطلع "WHERE 1=1 code=?" = خطأ نحوي.
// 2026-12-21: بيمشي على الشجرة كلها (مش routes/ بس) وبيمسك الشكلين: 'نص' و"نص" و`نص`.
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'test', 'docs', 'tmp', 'hbuilds', 'private-backups-diziel']);
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js') && e.name !== 'db.js') files.push(p);
  }
})(ROOT);
const OK_TAIL = /^\s*(AND|ORDER|LIMIT|GROUP|WHERE|HAVING|\)|,)/;
let fail = 0, checked = 0;
const re = /noTest\([^()]*\)\s*\+\s*(?:['"]([^'"]*)['"]|`([^`]*)`)/g;
for (const p of files) {
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (!line.includes('noTest(')) return;
    checked++;
    for (const mm of line.matchAll(re)) {
      const tail = (mm[1] !== undefined ? mm[1] : mm[2]) || '';
      if (tail === '' || OK_TAIL.test(tail)) continue;
      fail++;
      console.log('✗ ' + path.relative(ROOT, p) + ':' + (i + 1) + ' — بعد noTest شرط بلا AND: "' + tail.slice(0, 40) + '"');
    }
  });
}
console.log(fail ? '\n' + fail + ' فشل' : '\nكله نجح (' + checked + ' سطر فيه noTest · ' + files.length + ' ملف)');
process.exit(fail ? 1 : 0);
