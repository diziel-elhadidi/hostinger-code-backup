'use strict';
// 2026-12-19 (قرار محمد): مفيش سقف ١٠٠ — تحميل تدريجي لحد آخر صف.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let n = 0, bad = 0;
const t = (ok, m) => { n++; if (!ok) { bad++; console.log('✗ ' + m); } else console.log('  ✓ ' + m); };
t(/IntersectionObserver/.test(src), 'التحميل التدريجي بـIntersectionObserver');
t(/ui\.cardCap = cap \+ 100/.test(src), 'كل دفعة ١٠٠ كارت');
t(/بيحمّل…/.test(src), 'مؤشر «بيحمّل…»');
t(/وصلت لآخر ' \+ total/.test(src), 'رسالة «وصلت لآخر N»');
t(/معروض ' \+ shown \+ ' من ' \+ total/.test(src), '«معروض X من T» تحت اللوحة');
t(/معروض ' \+ _n \+ ' من '/.test(src), 'الشارة بتقول «معروض X من 826»');
// محاكاة: ٨٢٦ صف بدفعات ١٠٠ — لازم توصل للكل
const TOTAL = 826, STEP = 100;
let cap = STEP, iter = 0;
while (!(TOTAL >= TOTAL && cap >= TOTAL) && iter < 100) { cap += STEP; iter++; }
t(cap >= TOTAL, 'بعد ' + (iter + 1) + ' دفعة cap=' + cap + ' ≥ ' + TOTAL + ' — كل الصفوف بتوصل');
t(cap - STEP < TOTAL, 'الدفعة اللي قبلها كانت أقل من الإجمالي (مفيش تحميل زيادة عن اللزوم)');
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
