'use strict';
// scripts/lint-innerhtml.js — قاعدة lint: كل innerHTML لازم يكون واحد من التلاتة:
//   1) تفريغ: innerHTML = ''
//   2) جوّه dzSafeHtml(...) أو mdEsc(...) أو esc(...) — تنظيف قبل الحقن
//   3) سطر عليه تعليق // SAFE: <السبب> (مثال: رسم SVG ثابت مكتوب في الكود)
// أي حالة تانية = فشل (exit 1) وبتطبع رقم السطر.
const fs = require('node:fs'), path = require('node:path');
const FILES = process.argv.slice(2).length ? process.argv.slice(2) : ['public/app.js'];
let bad = 0, total = 0;
for (const f of FILES) {
  const lines = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (!/\.innerHTML\s*=/.test(line) && !/insertAdjacentHTML\s*\(/.test(line) && !/document\.write\s*\(/.test(line)) return;
    total++;
    const rhs = line.slice(line.indexOf('=') + 1);
    const prev = i > 0 ? lines[i - 1] : '';
    const ok = /^\s*(''|""|``)\s*;?/.test(rhs) || /dzSafeHtml\(|mdEsc\(|\besc\(|escapeHtml\(/.test(line) || /SAFE:/.test(line) || /SAFE:/.test(prev);   // تعليق SAFE مقبول في نفس السطر أو اللي قبله
    if (!ok) { bad++; console.log('✗ ' + f + ':' + (i + 1) + ' — ' + line.trim().slice(0, 140)); }
  });
}
console.log('lint-innerhtml: ' + total + ' حالة · ' + bad + ' مخالفة');
process.exit(bad ? 1 : 0);
