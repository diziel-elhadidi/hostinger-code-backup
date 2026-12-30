'use strict';
// test/uj-ux-note-01.test.js — UJ-UX-NOTE-01: أشرطة وشروط كارت النقلة في الوضع الغامق.
// العيب: ألوان الحالة كانت inline في app.js بألوان الوضع الفاتح، فكانت على الغامق:
//   الشرط الناقص #8A4B00 = 1.99:1 · المتحقق #1E7B34 = 2.54:1 · سطر الديبوزيت #1F2A44 = 1.05:1.
// الإصلاح: فئات .dz-cond-* / .dz-note / .dz-dep-line في ux-fixes.css بلون لكل وضع.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const UX = fs.readFileSync(path.join(ROOT, 'public', 'ux-fixes.css'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

function lum(h) {
  h = String(h).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const ratio = (a, b) => { const x = lum(a), y = lum(b), hi = Math.max(x, y), lo = Math.min(x, y); return (hi + 0.05) / (lo + 0.05); };
const darkRule = (sel) => (UX.match(new RegExp('html\\[data-theme="dark"\\] ' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{[^}]*color:\\s*(#[0-9A-Fa-f]{6})')) || [])[1];

// ١) الأرقام القديمة موثّقة (الدليل إن العيب حقيقي)
ok(ratio('#8A4B00', '#1E3138') < 3, 'القديم: الشرط الناقص كان ' + ratio('#8A4B00', '#1E3138').toFixed(2) + ':1 (تحت AA)');
ok(ratio('#1E7B34', '#1E3138') < 3, 'القديم: الشرط المتحقق كان ' + ratio('#1E7B34', '#1E3138').toFixed(2) + ':1');
ok(ratio('#1F2A44', '#1E3138') < 3, 'القديم: سطر الديبوزيت كان ' + ratio('#1F2A44', '#1E3138').toFixed(2) + ':1');

// ٢) الفئات الجديدة على الغامق بتعدّي AA
const pairs = [
  ['.dz-cond-bad', '#1E3138', 'الشرط الناقص'],
  ['.dz-cond-ok', '#1E3138', 'الشرط المتحقق'],
  ['.dz-dep-line', '#1E3138', 'سطر الديبوزيت'],
  ['.dz-note', '#16202B', 'الشريط المعلوماتي (بوابة الديبوزيت متوقفة)'],
  ['.dz-note-warn', '#3A2E00', 'شريط التحذير']
];
pairs.forEach(([sel, bg, label]) => {
  const c = darkRule(sel);
  ok(!!c, 'قاعدة ' + sel + ' في الوضع الغامق موجودة', c);
  const r = c ? ratio(c, bg) : 0;
  ok(r >= 4.5, label + ' يعدّي AA (' + c + ' على ' + bg + ' = ' + r.toFixed(2) + ':1)');
});

// ٣) الشاشة بتستخدم الفئات، مفيش ألوان الحالة inline
const box = APP.slice(APP.indexOf('function moveGateBox(row, mv, reload)'), APP.indexOf('function moveGateBox(row, mv, reload)') + 7000);
ok(/class: 'dz-cond ' \+ \(c\.ok \? 'dz-cond-ok' : 'dz-cond-bad'\)/.test(box), 'صفوف الشروط بقت فئات');
ok(/class: 'dz-dep-line' \+ \(c\.ok \? '' : ' bad'\)/.test(box), 'سطر الديبوزيت بقى فئة');
ok(/st\.off_notice \? h\('div', \{ class: 'dz-note' \}/.test(box), 'شريط «بوابة الديبوزيت متوقفة» بقى فئة');
ok(/st\.warned_note \? h\('div', \{ class: 'dz-note dz-note-warn' \}/.test(box), 'سطر تحذير التدقيق بقى فئة');
ok(/st\.override_line \? h\('div', \{ class: 'dz-note dz-note-warn' \}/.test(box), 'شريط الاستثناء بقى فئة');
ok(!/color:#8A4B00|color:' \+ color|color:#1F2A44/.test(box), 'مفيش ألوان حالة inline فاضلة في الكارت');
ok(/\.dz-note \{[^}]*background: #F4F7FA/.test(UX), 'وفي وضع فاتح كمان للفئة نفسها');

console.log('\nuj-ux-note-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
