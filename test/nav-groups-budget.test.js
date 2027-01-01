'use strict';
// ============================================================================
// test/nav-groups-budget.test.js — NAV_GROUPS ما تقلّش أبدًا
//
//   السبب: ٣١ ديسمبر ٢٠٢٦ — دمج `UJ-SOP-8` جاب نسخة `public/app.js` من فرع
//   أقدم، وقايمة `NAV_GROUPS` عنده كانت ناقصة ٥ مفاتيح موجودة على اللايف
//   (project_members · transport_plans · driver_moves · partnerfund ·
//   advisor_deadlines). لو أخدنا الملف زي ما هو، خمس شاشات كانوا هيختفوا
//   من القايمة بهدوء — مفيش تيست كان هيلاحظ.
//
//   القاعدة: أي مفتاح موجود في خط الأساس لازم يفضل موجود. الزيادة مسموحة
//   (وبتطلع كتنبيه عشان تحدّث خط الأساس لو حبيت تثبّتها).
//
//   التشغيل: node test/nav-groups-budget.test.js
//   تحديث خط الأساس (بعد مراجعة): node test/nav-groups-budget.test.js --update
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const APP = path.join(__dirname, '..', 'public', 'app.js');
const BASE = path.join(__dirname, 'nav-groups-baseline.json');

function keysOf(src) {
  const m = src.match(/const NAV_GROUPS = (\[\[[\s\S]*?\]\]);/);
  if (!m) return null;
  let arr;
  try { arr = eval(m[1]); } catch (e) { return null; }   // المصفوفة نصوص بس — eval آمن هنا
  const set = new Set();
  for (const g of arr) for (const k of (g[1] || [])) set.add(String(k));
  return set;
}

const src = fs.readFileSync(APP, 'utf8');
const cur = keysOf(src);
if (!cur) { console.log('✗ مش لاقي NAV_GROUPS في public/app.js'); process.exit(1); }

if (process.argv.includes('--update')) {
  const out = { note: 'مفاتيح NAV_GROUPS — ما تقلّش. حدّثها بعد مراجعة.', keys: [...cur].sort() };
  fs.writeFileSync(BASE, JSON.stringify(out, null, 1) + '\n');
  console.log('✓ خط الأساس اتحدّث — ' + cur.size + ' مفتاح');
  process.exit(0);
}

if (!fs.existsSync(BASE)) { console.log('✗ خط الأساس مش موجود: ' + BASE); process.exit(1); }
const base = new Set((JSON.parse(fs.readFileSync(BASE, 'utf8')).keys || []).map(String));

const lost = [...base].filter((k) => !cur.has(k));
const added = [...cur].filter((k) => !base.has(k));

if (lost.length) {
  console.log('✗ ' + lost.length + ' مفتاح اختفوا من NAV_GROUPS (مايصحّ):');
  for (const k of lost) console.log('   - ' + k);
}
if (added.length) console.log('• ' + added.length + ' مفتاح جديد (مسموح — حدّث خط الأساس لو عايز تثبّته): ' + added.join(' · '));

const n = base.size;
console.log((lost.length ? 'FAIL' : 'OK') + ' nav-groups — ' + (n - lost.length) + '/' + n + ' مفتاح من خط الأساس موجود · الإجمالي الحالي ' + cur.size);
process.exit(lost.length ? 1 : 0);
