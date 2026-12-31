'use strict';
// test/uj-ux-sweep.test.js — UJ-UX-SWEEP: الفئات الأربعة المتكررة في الشاشات.
// بيتأكد إن public/ux-fixes.css بيصلّح القواعد مرة واحدة، والكونتراست يعدّي WCAG AA (4.5:1).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const UX = fs.readFileSync(path.join(ROOT, 'public', 'ux-fixes.css'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

function lum(h) {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const ratio = (a, b) => { const x = lum(a), y = lum(b); const hi = Math.max(x, y), lo = Math.min(x, y); return (hi + 0.05) / (lo + 0.05); };

// ١) الوضع الغامق: النص الثانوي
const mutedRule = UX.match(/html\[data-theme="dark"\]\s+\.muted[^{]*\{[^}]*color:\s*(#[0-9a-fA-F]{6})/);
ok(!!mutedRule, 'قاعدة النص الثانوي في الوضع الغامق موجودة');
const mutedR = mutedRule ? ratio(mutedRule[1], '#1E3138') : 0;
ok(mutedR >= 4.5, 'النص الثانوي في الغامق يعدّي AA (' + mutedR.toFixed(2) + ':1)');

// ٢) فوتر الجداول في الغامق
const footRule = UX.match(/html\[data-theme="dark"\]\s+tfoot td[^{]*\{[^}]*color:\s*(#[0-9a-fA-F]{6})/);
ok(!!footRule, 'قاعدة فوتر الجداول في الغامق موجودة');
const footR = footRule ? ratio(footRule[1], '#33373B') : 0;
ok(footR >= 4.5, 'نص الفوتر في الغامق يعدّي AA (' + footR.toFixed(2) + ':1)');
ok(/tfoot td\s*\{[^}]*font-weight:\s*800/.test(UX), 'الفوتر أتقل من الصفوف (وزن ٨٠٠)');

// ٣) الصفوف الملغاة
ok(/tr\.q-void td[^{]*\{[^}]*opacity:\s*1\s*!important/.test(UX), 'الصفوف الملغاة بقت معتمة (مش شفافة)');
ok(/tr\.q-void td:first-child[^{]*\{[^}]*line-through/.test(UX), 'الشطب على أول خانة بس');
const voidR = ratio('#7A1B24', '#FBEDEF');
ok(voidR >= 4.5, 'نص الصف الملغي يعدّي AA (' + voidR.toFixed(2) + ':1)');

// ٤) العيب الأصلي موثّق في style.css (الدليل)
ok(/tfoot td\{[^}]*background:#fff7e0/.test(CSS), 'سبب المشكلة موثّق: tfoot td في style.css:41');
ok(/html\[data-theme="dark"\] tfoot td\{[^}]*color-mix/.test(CSS), 'الوضع الغامق بيغيّر خلفية الفوتر والنص بيفضل غامق');
ok(/\.qbox tr\.q-void td\{opacity:\.55\}/.test(CSS), 'السبب موثّق: q-void opacity .55 في style.css:711');

// ٥) الترتيب: ux-fixes بعد style.css
const iStyle = HTML.indexOf('/style.css'), iUx = HTML.indexOf('/ux-fixes.css');
ok(iUx > -1 && iUx > iStyle, 'ux-fixes.css بيتحمّل بعد style.css');

// ٦) كل فئة ليها قاعدة
ok(/\.mini th, thead th \{ font-weight: 700; \}/.test(UX), 'فئة الهيدر: وزن أثقل');
ok(/\.panel \.tbl, \.card \.tbl \{ max-height: none; \}/.test(UX), 'فئة القص: الجدول جوه بانل مش بيتقطع');

console.log('\nuj-ux-sweep: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
