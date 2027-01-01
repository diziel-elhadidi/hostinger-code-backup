'use strict';
// ============================================================================
// Cairo خط متغيّر — أي @font-face بيقفل الوزن على رقم واحد بيلغي العريض
//   node test/font-weights.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
const BOL = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
const cairoBlocks = (CSS.match(/@font-face\{[^}]*Cairo-[^}]*\}/g) || []);
ok(cairoBlocks.length > 0, 'فيه @font-face لـ Cairo في style.css', String(cairoBlocks.length));
const single = cairoBlocks.filter((b) => /font-weight:\s*\d{3}\s*[;}]/.test(b));
ok(single.length === 0, 'مفيش @font-face لـ Cairo مقفول على وزن واحد', single.length + ' قاعدة');
ok(cairoBlocks.every((b) => /font-weight:\s*100 900/.test(b)), 'كل قواعد Cairo بتعلن المدى 100-900');
ok(/font-weight:100 900/.test(BOL), 'بوليصلة الطباعة بتستخدم المدى 100-900');
ok(!/Cairo-400-arabic\.woff2'\) format\('woff2'\);font-weight:400\}/.test(BOL), 'بوليصلة الطباعة مش مقفولة على 400');

console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
