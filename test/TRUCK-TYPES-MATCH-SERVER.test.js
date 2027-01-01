'use strict';
// ============================================================================
// test/TRUCK-TYPES-MATCH-SERVER.test.js — ١ يناير ٢٠٢٧
//   تيست 319276076 حقن `type: 'قلاب'` واترفض ٤٠٠ — وده **صح**: «قلاب» جسم مش نوع
//   (truckunit.js: TYPES = جامبو · تريلا · جرار، وBODY_WORDS فيها «قلاب»).
//   الحارس بيثبّت التلاتة:
//     (أ) أنواع الشاشة = TYPES في السيرفر — مفيش نوع في الشاشة مش في السيرفر
//     (ب) «قلاب» جسم: مرفوض في خانة النوع، ومقبول كجسم
//     (ج) الشاشة بتقرا قايمة السيرفر الحية (truck_type_allowed) مش قايمة مكتوبة
//   التشغيل: node test/TRUCK-TYPES-MATCH-SERVER.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const TU = require(path.join(ROOT, 'truckunit.js'));
const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

t('١) أنواع السيرفر تلاتة بالظبط', Array.isArray(TU.TYPES) && TU.TYPES.length === 3, JSON.stringify(TU.TYPES));
t('٢) الأنواع = جامبو · تريلا · جرار', JSON.stringify(TU.TYPES) === JSON.stringify(['جامبو', 'تريلا', 'جرار']), JSON.stringify(TU.TYPES));

// (أ) القايمة الثابتة في الشاشة (احتياطي) — كل عنصر لازم يبدأ بنوع معتمد
const m = src.match(/const TRUCK_KINDS = \[([\s\S]*?)\]/);
t('٣) قايمة الشاشة الاحتياطية موجودة', !!m);
if (m) {
  const items = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  const bad = items.filter((v) => { const g = TU.typeGuard(v); return !g.ok; });
  t('٤) كل نوع في الشاشة مقبول من السيرفر', bad.length === 0, bad.join(' · '));
  t('٥) مفيش «قلاب» كنوع في الشاشة', !items.includes('قلاب'), items.filter((x) => /قلاب/.test(x)).join(' · '));
  t('٦) فيه عناصر فعلًا (' + (m[1].match(/'/g) || []).length + ')', items.length > 3, String(items.length));
}

// (ب) «قلاب» جسم مش نوع
t('٧) typeGuard بيقبل التلاتة المعتمدة', ['جامبو', 'تريلا', 'جرار'].every((x) => TU.typeGuard(x).ok));
const q = TU.typeGuard('قلاب');
t('٨) typeGuard بيرفض «قلاب» كنوع', q.ok === false, JSON.stringify(q));
t('٩) الرفض بيقول إنه جسم مش نوع', /جسم|body/i.test(String(q.message || '') + String(q.code || '')), q.code + ' / ' + q.message);
t('١٠) «قلاب» مذكور في BODY_WORDS', /BODY_WORDS\s*=\s*\[[^\]]*'قلاب'/.test(fs.readFileSync(path.join(ROOT, 'truckunit.js'), 'utf8')));

// (ج) الشاشة بتقرا قايمة السيرفر
t('١١) الشاشة بتاخد truck_type_allowed من السيرفر', /L\.truck_type_allowed/.test(src));
t('١٢) القايمة المكتوبة احتياطي بس', /TRUCK_KINDS_LIVE|احتياطي/.test(src));

console.log('\nTRUCK-TYPES-MATCH-SERVER: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
