'use strict';
// ============================================================================
// test/no-unsafe-money-parse.test.js — حارس: ممنوع قراءة مبلغ من الطلب بدون تحويل آمن
//
//   السبب: «٥٬٠٠٠» بأرقام عربية كانت بتتقرا **صفر** في ٧٩ دالة مساعدة، وبوابات فلوس بتعدّي.
//   الحارس ده بيفشل لو ظهر:
//     (أ) نداء مباشر   Number(b.price) · +input.amount · parseFloat(req.body.fee) … على حقل مالي
//     (ب) دالة مساعدة  const num = … / const money = … في ملف بيقرا جسم طلب، ومن غير تحويل أرقام عربية
//   الاستثناءات في ALLOW (فورمات عرض بس) — وكل استثناء ليه سبب مكتوب.
//
//   التشغيل: node test/no-unsafe-money-parse.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MONEY = /(price|amount|fee|cost|net|total|rate|salary|paid|deposit|balance|value|vat|discount|charge|credit|debit|sum|budget|commission)/i;
const SAFE = /(numinput|toMoney|toNum|NI\.|arDigits|\bAR\(|\\u0660|٠-٩|٠١٢٣٤٥٦٧٨٩)/;

// (أ) نداءات مباشرة على حقول مالية من جسم الطلب
const CALL = /(?:Number\(|parseFloat\(|\+\s*|num\(|money\()\s*(?:b|input|body|req\.body)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)/g;
// (ب) تعريف دالة مساعدة
const HELPER = /(?:const|let|var)\s+(num|money|numOr)\s*=|function\s+(num|money)\s*\(/;

// استثناءات: فورمات عرض (بتاخد رقم وترجّعه نص) — مش قراءة مدخلات
const ALLOW_HELPERS = new Set([
  'bol.js',            // toLocaleString للعرض
  'assist.js',         // toLocaleString للعرض
  'pub_clientroom.js', // فورمات شاشة العميل
]);

function files(dir, acc) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'test') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name === 'public' || e.name === 'ops' || e.name === 'scripts') files(p, acc); continue; }
    if (e.name.endsWith('.js')) acc.push(p);
  }
  return acc;
}

const findings = [];
for (const f of files(ROOT, [])) {
  const rel = path.relative(ROOT, f).replace(/\\/g, '/');
  let src;
  try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  const lines = src.split('\n');
  const readsBody = /readBody\(|req\.body/.test(src);
  lines.forEach((l, i) => {
    if (SAFE.test(l)) return;
    // كود المتصفح: `b`/`input` فيه عناصر DOM مش جسم طلب — بيتفلتر بالعلامات دي
    if (/\.value\b|dataset|querySelector|addEventListener|\.files\b/.test(l)) return;
    let m; CALL.lastIndex = 0;
    while ((m = CALL.exec(l)) !== null) {
      if (!readsBody) break;   // النداء المباشر معتبر بس في ملف بيقرا جسم طلب
      if (MONEY.test(m[1])) findings.push({ file: rel, line: i + 1, kind: 'call', field: m[1], text: l.trim().slice(0, 120) });
    }
    if (readsBody && HELPER.test(l) && !ALLOW_HELPERS.has(rel)) {
      const body = lines.slice(i, i + 3).join(' ');
      if (!SAFE.test(body)) findings.push({ file: rel, line: i + 1, kind: 'helper', field: (l.match(HELPER) || [])[1] || 'money', text: l.trim().slice(0, 120) });
    }
  });
}

if (findings.length) {
  console.error('✗ قراءة مبالغ بدون تحويل آمن: ' + findings.length + ' موضع\n');
  for (const x of findings.slice(0, 200)) console.error(`  ${x.file}:${x.line}  [${x.kind}]  ${x.field}  —  ${x.text}`);
  if (findings.length > 200) console.error(`  … و${findings.length - 200} كمان`);
  console.error('\nالحل: require(\'./numinput\').toMoney / toNum — بترجّع null مش صفر.');
  process.exit(1);
}
console.log('✓ مفيش قراءة مبالغ بدون تحويل آمن');
