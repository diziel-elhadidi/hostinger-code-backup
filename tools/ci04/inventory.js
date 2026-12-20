#!/usr/bin/env node
'use strict';
// UJ-CI-04 — قارئ الجرد. بيطبع الأرقام وبيتحقق من القرارات. مفيش كتابة.
//   node tools/ci04/inventory.js            ملخص
//   node tools/ci04/inventory.js --list     كل الصفوف
const fs = require('node:fs'), path = require('node:path');
const TSV = path.join(__dirname, 'inventory.tsv');
const DEC = ['ينشر', 'يتشال', 'مع فرعه', 'مراجعة (سيرفر)'];
const lines = fs.readFileSync(TSV, 'utf8').split('\n').filter((l) => l.trim());
const rows = lines.slice(1).map((l) => l.split('\t'));
const by = {}; for (const r of rows) by[r[5]] = (by[r[5]] || 0) + 1;
const bad = rows.filter((r) => DEC.indexOf(r[5]) < 0);
if (process.argv.includes('--list')) for (const r of rows) console.log([r[5], r[0], r[1], r[2] + ' فرع'].join('\t'));
console.log('ملفات مش على خط الأساس: ' + rows.length);
for (const d of DEC) console.log('  ' + d + ': ' + (by[d] || 0));
if (bad.length) { console.log('صفوف بلا قرار: ' + bad.length); process.exit(1); }
console.log('كل صف له قرار ✓');
