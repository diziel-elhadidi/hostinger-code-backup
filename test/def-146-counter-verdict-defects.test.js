'use strict';
// DEF-146 / COUNTER-VERDICT-DEFECTS — التيست اللي بيطبع ✗ لازم يخرج بكود غير صفر.
// العدّاد بياخد كود الخروج (قرار main ٢٥ ديسمبر)، فالتيست اللي بيطبع ✗ ويخرج ٠ بيتسجل ناجح كذبًا.
const fs = require('fs');
const path = require('path');
const dir = __dirname;
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };

// ١) العيب اللي اتلقى بالمسح: ملف واحد كان بيطبع ✗ فشل ويخرج ٠
const scp = fs.readFileSync(path.join(dir, 'shortage-creditnote-path.test.js'), 'utf8');
t('shortage-creditnote-path: الخروج على عدد الفشل', /process\.exit\(fails \? 1 : 0\)/.test(scp));
t('shortage-creditnote-path: مفيش exit(0) مطلق', !/process\.exit\(0\)/.test(scp));

// ٢) مسح عام: مفيش ملف بيطبع «✗ فشل» ومعاه exit(0) بس
const files = fs.readdirSync(dir).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f));
const offenders = files.filter((f) => {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  if (!/✗\s*فشل/.test(s)) return false;
  const exits = s.match(/process\.exit[^\n;]{0,40}/g) || [];
  return exits.length > 0 && exits.every((e) => /\(\s*0\s*\)/.test(e));
});
t('مفيش ملف بيطبع «✗ فشل» ويخرج ٠', offenders.length === 0, offenders.join(' · '));

// ٣) التيستات اللي بتطبع «0✗» كنص ثابت وبتفشل بـassert — سليمة، مفيش exit(0) مطلق
const staticOnly = files.filter((f) => {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  return /0✗/.test(s) && /require\(['"](node:)?assert/.test(s);
});
t('الملفات اللي بتطبع «0✗» ثابت بتفشل بـassert (مش عيب)', staticOnly.length >= 10, 'العدد: ' + staticOnly.length);

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
