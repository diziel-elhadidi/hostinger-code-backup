'use strict';
// ============================================================================
// printed-money.test.js — حارس الأرقام المكتوبة بالحروف في نص بيطلع للعميل.
//
//   «٠.٥٪ من النولون» مكتوبة في سترينج = العميل بيقرا رقم مش جاي من الإعدادات.
//   الحارس بيمسك أي سترينج فيه رقم + علامة فلوس/نسبة، و**بيستثني** النص المبني
//   من متغير (`${pct}%`) لأنه بيتحسب وقت التشغيل.
//
//   node test/printed-money.test.js
//   node test/printed-money.test.js --update-baseline
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const CFG = require('./printed-money.config');
const ROOT = path.join(__dirname, '..');
const ESCAPE = 'PRINT-MONEY:';

// سترينج: '...' أو "..." أو `...`
const STR = /'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)"|`([^`\\]*(?:\\.[^`\\]*)*)`/g;

function scanFile(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return [];
  const out = [];
  fs.readFileSync(abs, 'utf8').split('\n').forEach((line, i) => {
    if (line.includes(ESCAPE)) return;
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    let m;
    STR.lastIndex = 0;
    while ((m = STR.exec(line)) !== null) {
      const s = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
      if (!s) continue;
      if (s.includes('${')) continue;                 // مبني من متغير — مش رقم مكتوب
      if (!CFG.digit.test(s) || !CFG.moneyMark.test(s)) continue;
      out.push(rel + ':' + (i + 1) + '  [' + s.replace(/\s+/g, ' ').slice(0, 70) + ']  رقم مكتوب في نص بيطلع للعميل');
    }
  });
  return out;
}

function violations() {
  const out = [];
  for (const rel of CFG.scan) out.push(...scanFile(rel));
  return [...new Set(out)];
}

const basePath = path.join(__dirname, 'printed-money-baseline.txt');
const found = violations();

if (process.argv.includes('--update-baseline')) {
  fs.writeFileSync(basePath, found.join('\n') + (found.length ? '\n' : ''));
  console.log('كتبت خط الأساس: ' + found.length + ' نص.');
  process.exit(0);
}
if (!fs.existsSync(basePath)) {
  console.log('مفيش خط أساس بعد — تقرير فقط، مش فشل.');
  console.log(found.length ? found.join('\n') : 'مفيش أرقام مكتوبة في نصوص مطبوعة.');
  console.log('\nلتشغيل الحارس: node test/printed-money.test.js --update-baseline');
  process.exit(0);
}
const known = new Set(fs.readFileSync(basePath, 'utf8').split('\n').filter(Boolean));
const fresh = found.filter((v) => !known.has(v));
if (fresh.length) {
  console.error('أرقام مكتوبة في نصوص بتطلع للعميل — ' + fresh.length + ' جديدة:');
  for (const v of fresh) console.error('  ' + v);
  console.error('\nالبديل: اقرا الرقم من الإعدادات وحطه في ${...} جوه النص.');
  console.error('لو النص مش بيطلع للعميل (تعليق داخلي)، حط ' + ESCAPE + ' على السطر.');
  process.exit(1);
}
console.log('تمام — مفيش أرقام جديدة في نصوص مطبوعة (' + known.size + ' معروفة).');
