'use strict';
// ============================================================================
// test/def-391-operating-units.test.js — DEF-391 · BR-12 (٣١ ديسمبر ٢٠٢٦)
//
// العيب: قايمة «وحدة التشغيل» (جامبو · تريلا · جرار · لوبيد) مكانتش معرّفة في meta.js خالص،
//   والكود بيستخدم أسماء منها بالحرف في أماكن التسعير (detKindOf · weigh.js DEFAULT_EMPTY · compute.js).
//   النتيجة: تصنيفين متخلطين — أنواع شاحنات (تريلا ستارة · جامبو NPR 7000) ووحدات تشغيل — ومفيش مرجع واحد.
//
// الإصلاح: meta.js فيه OPERATING_UNITS + unitOfType()، وdetKindOf وweigh بيسألوا نفس المكان.
//   مفيش رقم فلوس اتغيّر: نتائج detKindOf والوزن الفارغ الافتراضي هي هي بالحرف.
//
//   node test/def-391-operating-units.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) القايمة معرّفة في meta.js بالوحدات الأربعة
ok(Array.isArray(M.OPERATING_UNITS), '١) meta.js عرّف OPERATING_UNITS', typeof M.OPERATING_UNITS);
ok(JSON.stringify(M.OPERATING_UNITS) === JSON.stringify(['جامبو', 'تريلا', 'جرار', 'لوبيد']), '١) الوحدات الأربعة بالحرف (جامبو · تريلا · جرار · لوبيد)', M.OPERATING_UNITS);

// ٢) التحويل من نوع الشاحنة للوحدة
const cases = [
  ['تريلا ستارة', 'تريلا'], ['تريلا جوانب (صندوق)', 'تريلا'], ['تريلا مبردة', 'تريلا'], ['تريلا حاويات', 'تريلا'],
  ['تريلا لوبد (معدات ثقيلة)', 'تريلا'], ['جامبو', 'جامبو'], ['جامبو NPR 7000', 'جامبو'], ['جامبو NQR 8000', 'جامبو'],
  ['جرار', 'جرار'], ['لوبيد', 'لوبيد'], ['لوبد', 'لوبيد'],
];
for (const [t, u] of cases) ok(M.unitOfType(t) === u, '٢) ' + t + ' ⇒ ' + u, M.unitOfType(t));
// اللي مش من الأربعة = null، مفيش تخمين
for (const t of ['دينا', 'نقل ربع', 'فرداني', 'رأس', 'ديل', 'ونش / رافعة', 'أخرى', '', null]) ok(M.unitOfType(t) === null, '٢) «' + String(t) + '» مالهاش وحدة معرّفة (null)', M.unitOfType(t));

// ٣) كل نوع في قايمة الأنواع الرسمية بيتحوّل لوحدة أو معرّف كـ«بلا وحدة» صراحة
const SPECS = Object.keys(M.truckSpecs(M.truckSpecs && {} ? {} : {}) || {});
const noUnit = ['نقل ربع', 'دينا', 'فرداني', 'رأس', 'ديل', 'ونش / رافعة', 'أخرى'];
let unmapped = [];
for (const k of SPECS) { const u = M.unitOfType(k); if (!u && noUnit.indexOf(k) < 0) unmapped.push(k); }
ok(unmapped.length === 0, '٣) كل نوع شاحنة رسمي إما لوحدة تشغيل أو معرّف «بلا وحدة»', unmapped);
ok(SPECS.length >= 10, '٣) القايمة اتقرات فعلاً من meta.truckSpecs', SPECS.length);

// ٤) سعر العطلة لوحدتين بس، والاتنين من القايمة الرسمية
ok(JSON.stringify(M.DET_KINDS) === JSON.stringify(['جامبو', 'تريلا']), '٤) DET_KINDS زي ما هي (مجموعة جزئية)', M.DET_KINDS);
ok(M.DET_KINDS.every((k) => M.OPERATING_UNITS.indexOf(k) >= 0), '٤) كل وحدة ليها سعر عطلة هي وحدة تشغيل معرّفة');

// ٥) detKindOf: نفس النتيجة القديمة بالحرف (مفيش رقم عطلة اتغيّر)
const det = [['تريلا ستارة', 'تريلا'], ['تريلا لوبد (معدات ثقيلة)', 'تريلا'], ['جامبو', 'جامبو'], ['جامبو NPR 7000', 'جامبو'],
  ['جرار', null], ['لوبيد', null], ['دينا', null], ['نقل ربع', null], ['', null]];
for (const [t, k] of det) ok(M.detKindOf(t) === k, '٥) detKindOf(' + (t || 'فاضي') + ') ⇒ ' + String(k), M.detKindOf(t));

// ٦) الوزن الفارغ الافتراضي بقى بيسأل وحدة التشغيل، مش مطابقة نصية محلية
const W = fs.readFileSync(path.join(ROOT, 'weigh.js'), 'utf8');
ok(/require\('\.\/meta'\)\.unitOfType\(name\)/.test(W), '٦) weigh.js بياخد الوزن الفارغ من وحدة التشغيل');
ok(/DEFAULT_EMPTY_BY_UNIT = \{ 'تريلا': 22000, 'جرار': 22000, 'جامبو': 3000 \}/.test(W), '٦) نفس أرقام الوزن الفارغ القديمة (٢٢٠٠٠ / ٢٢٠٠٠ / ٣٠٠٠)');
ok(!/\['تريلا', 22000\], \['جرار', 22000\], \['جامبو', 3000\]/.test(W), '٦) المطابقة النصية القديمة اتشالت من weigh.js');

// ٧) detKindOf مابقاش فيه تصنيف مكتوب بالإيد
const MS = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
ok(/const detKindOf = \(t\) => \{ const u = unitOfType\(t\);/.test(MS), '٧) detKindOf بيقرا من unitOfType');
ok(!/t\.startsWith\('تريلا'\) \? 'تريلا' : t\.includes\('جامبو'\)/.test(MS), '٧) مطابقة النص القديمة اتشالت من meta.js');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
