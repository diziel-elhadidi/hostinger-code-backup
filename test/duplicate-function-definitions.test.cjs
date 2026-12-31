'use strict';
// ============================================================================
// test/duplicate-function-definitions.test.cjs — DUPLICATE-FUNCTION-DEFINITIONS
//   العيب: نفس الدالة معرّفة مرتين في نفس الملف — النسخة التانية بتغلب الأولى بصمت،
//   فأي إصلاح في الأولى بيضيع (opsaccept.ownersOfTruck كانت مكرّرة).
//   الإصلاح: 3665496. الدليل: على 5e1873cb بيفشل، على 3665496 بيعدي.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
const dups = [];
// ٣١ ديسمبر ٢٠٢٦: الفحص بقى **لكل نطاق** مش لكل ملف. دالة جوه قالب HTML (template literal) بتشتغل
//   في المتصفح ومش بتغلب دالة الموديول اللي على السيرفر — كان الفحص بيعدّها تكرار ويطلع إنذار كاذب
//   (taskplan.js: esc على السيرفر + esc جوه <script> في الصفحة). التكرار الحقيقي هو اللي في نفس النطاق.
function scopesOf(src) {
  const out = []; let buf = [], inT = false, i = 0, tpl = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { buf.push(src.slice(i, i + 2)); i += 2; continue; }
    if (c === '`') {
      if (!inT) { out.push({ kind: 'module', text: buf.join('') }); buf = []; inT = true; tpl++; }
      else { out.push({ kind: 'template#' + tpl, text: buf.join('') }); buf = []; inT = false; }
      i++; continue;
    }
    buf.push(c); i++;
  }
  out.push({ kind: inT ? 'template#' + tpl : 'module', text: buf.join('') });
  return out;
}
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const sc of scopesOf(src)) {
    const m = new Map();
    for (const line of sc.text.split('\n')) {
      const mm = /^function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(line);
      if (mm) m.set(mm[1], (m.get(mm[1]) || 0) + 1);
    }
    for (const [name, n] of m) if (n > 1) dups.push(f + ' :: ' + sc.kind + ' :: ' + name + ' ×' + n);
  }
}
ok(files.length > 50, 'DUPLICATE-FUNCTION-DEFINITIONS: بيفحص موديولات المشروع (' + files.length + ' ملف)', files.length);
ok(dups.length === 0, 'DUPLICATE-FUNCTION-DEFINITIONS: مفيش دالة معرّفة مرتين في نفس الملف', dups.slice(0, 8));

// الدالة اللي كانت مكرّرة بالتحديد: مرة واحدة في opsaccept
const OA = fs.readFileSync(path.join(ROOT, 'opsaccept.js'), 'utf8');
const n1 = (OA.match(/^function\s+ownersOfTruck\s*\(/gm) || []).length;
ok(n1 === 1, 'DUPLICATE-FUNCTION-DEFINITIONS: ownersOfTruck معرّفة مرة واحدة في opsaccept.js', n1);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
