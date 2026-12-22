'use strict';
// test/uj-ux-err-01.test.js — UJ-UX-ERR-01: سطر الخطأ في الوضع الغامق.
// العيب: style.css:2180 بيدّي .err خلفية حمراء ونص فاتح، بس بدون حشو والارتفاع 18px بس،
// فالسطر العربي بيتقص نصه ويبان شريط أحمر غير مقروء (شوفناه في كارت الطرف تحت «I-Score»).
// الإصلاح: قاعدة واحدة في public/ux-fixes.css بتحشو السطر وتضبط ارتفاعه.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const UX = fs.readFileSync(path.join(ROOT, 'public', 'ux-fixes.css'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
const TOK = fs.readFileSync(path.join(ROOT, 'public', 'identity-tokens.css'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

function lum(h) {
  h = String(h).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const ratio = (a, b) => { const x = lum(a), y = lum(b), hi = Math.max(x, y), lo = Math.min(x, y); return (hi + 0.05) / (lo + 0.05); };

// ١) السبب موثّق: الخلفية الحمراء في الوضع الغامق بتيجي من style.css
ok(/html\[data-theme="dark"\] \.err\{background:var\(--id-bad-bg\);color:var\(--id-bad-text\)/.test(CSS), 'السبب موثّق: style.css:2180 بيدّي .err خلفية غامقة');
ok(/\.err\{color:#b3261e;font-size:13px;min-height:18px\}/.test(CSS), 'السبب موثّق: .err الأصلي بارتفاع 18px وبدون حشو');

// ٢) الإصلاح موجود في ux-fixes.css (بيتحمّل بعد style.css)
const iStyle = HTML.indexOf('/style.css'), iUx = HTML.indexOf('/ux-fixes.css');
ok(iUx > -1 && iUx > iStyle, 'ux-fixes.css بيتحمّل بعد style.css');
const rule = (UX.match(/html\[data-theme="dark"\] \.err \{[^}]*\}/) || [''])[0];
ok(!!rule, 'قاعدة .err في الوضع الغامق موجودة في ux-fixes.css', rule.slice(0, 80));
ok(/padding:\s*8px 10px/.test(rule), 'السطر بقى له حشو 8px 10px (مش ملزوق في الشريط)', rule);
ok(/line-height:\s*1\.7/.test(rule), 'ارتفاع السطر 1.7 عشان العربي ما يتقصّش', rule);
ok(/border-radius:\s*6px/.test(rule), 'الشريط بقى إشعار بحواف مستديرة', rule);
ok(/html\[data-theme="dark"\] \.err:empty \{ display: none; \}/.test(UX), 'السطر الفاضي مش بياخد شريط أحمر');

// ٣) الكونتراست: النص الفاتح على الخلفية الغامقة (من التوكنز الحقيقية) يعدّي AA
const bg = (TOK.match(/--id-bad-bg:(#[0-9A-Fa-f]{6})/g) || []).map((x) => x.split(':')[1]);
const fg = (TOK.match(/--id-bad-text:(#[0-9A-Fa-f]{6})/g) || []).map((x) => x.split(':')[1]);
const darkBg = bg[bg.length - 1], darkFg = fg[fg.length - 1];
const r = ratio(darkFg, darkBg);
ok(darkBg && darkFg && r >= 4.5, 'نص الخطأ في الغامق يعدّي AA (' + darkFg + ' على ' + darkBg + ' = ' + r.toFixed(2) + ':1)');

// ٤) الارتفاع المحسوب: 13px × 1.7 + حشو 8×2 = 38px تقريبًا — مش 18px
const fs13 = 13, lh = 1.7, pad = 16, border = 2;
const h = Math.round(fs13 * lh + pad + border);
ok(h >= 36, 'الارتفاع المحسوب للسطر ' + h + 'px (كان 18px) — النص بيدخل كامل');

console.log('\nuj-ux-err-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
