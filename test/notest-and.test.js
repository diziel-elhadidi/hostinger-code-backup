'use strict';
// test/notest-and.test.js — 2026-12-20 (أمر main): D.noTest() بترجّع " AND ...=0 " أو ''،
// فلو لزقتها في كويري وبعدها شرط بدون AND يطلع "WHERE 1=1 code=?" = خطأ نحوي (١٥ موضع اتصلحوا النهاردة).
const fs = require('node:fs'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && f !== 'db.js');
let fail = 0, checked = 0;
for (const f of files) {
  const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (!line.includes('noTest(')) return;
    checked++;
    for (const mm of line.matchAll(/noTest\([^)]*\)\s*\+\s*'([^']*)'/g)) {
      const tail = mm[1];
      if (tail === '' || /^\s*(AND|ORDER|LIMIT|GROUP)\b/.test(tail)) continue;
      fail++; console.log('✗ ' + f + ':' + (i + 1) + ' — بعد noTest شرط بلا AND: "' + tail.slice(0, 40) + '"');
    }
  });
}
console.log(fail ? `\n${fail} فشل` : `\nكله نجح (${checked} سطر فيه noTest)`);
process.exit(fail ? 1 : 0);
