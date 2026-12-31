'use strict';
// test/dup-functions.test.js — DUPLICATE-FUNCTION-DEFINITIONS
//
// ٢٣ ديسمبر ٢٠٢٦: الدوال المكررة في باندل الواجهة (public/*.js). لو نفس الاسم اتعريف مرتين على
// مستوى الملف، النسخة اللي بتشتغل هي **الأخيرة**، واللي قبلها كود ميت — أي إصلاح فيها مش بيأثر.
// ده حصل فعلًا مع custodyAckCard في public/app.js (اتعرّفت مرتين، نسخة مطابقة بالحرف،
// ٦٥١٣ و ٦٥٣١) — ١٦ سطر ميتين في الباندل المنشور.
//
// الحارس ده بيمنع رجوع العيب: بيدوّر على تعريفات مكررة **على مستوى الملف** بس.
// الدوال المتشابهة في الاسم جوه دوال تانية (draw/load/paint/render/refresh كـclosures)
// مش تكرار ومش عيب — عشان كده الفحص بيمشي على العمود صفر من غير مسافة بادئة.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'public');
const DECL = /^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/;
const EXPR = /^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\()/;

let bad = 0, files = 0, defs = 0;
const rows = [];

for (const name of fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).sort()) {
  const file = path.join(DIR, name);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  files++;
  const seen = new Map();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || /^\s/.test(line)) continue;   // مستوى الملف بس
    const m = DECL.exec(line) || EXPR.exec(line);
    if (!m) continue;
    defs++;
    if (!seen.has(m[1])) seen.set(m[1], []);
    seen.get(m[1]).push(i + 1);
  }
  for (const [fn, at] of seen) {
    if (at.length > 1) { bad++; rows.push({ file: name, fn, at }); }
  }
}

console.log('ملفات الواجهة: ' + files + ' · تعريفات على مستوى الملف: ' + defs);
if (bad) {
  for (const r of rows) console.log('✗ ' + r.file + ' · ' + r.fn + ' متعرّفة ' + r.at.length + ' مرات — سطور ' + r.at.join(' · ') + ' (اللي بتشتغل هي الأخيرة، والباقي كود ميت)');
  console.log('FAILED — ' + bad + ' دالة مكررة على مستوى الملف');
  process.exit(1);
}
console.log('OK — مفيش أي دالة متعرّفة مرتين على مستوى الملف');
