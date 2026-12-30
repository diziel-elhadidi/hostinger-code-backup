'use strict';
// بند 194 (ميزة FM-30): تتبع منطقي مستقل عن db.js لمنطق تعبئة قواعد السلامة الافتراضية
// وقاعدة عدم الكتابة فوق تعديل الأدمن.

function assert(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else { console.log('OK:', msg); } }

const SEED_SAFETY = { HAZMAT: 'إلزامي: ورقة بيانات السلامة (MSDS)...', CHILLED: 'التحقق من حرارة التبريد...' };

// محاكاة شرط التحديث: UPDATE ... WHERE code=? AND (safety_rules IS NULL OR TRIM(safety_rules)='')
function seedRow(row, code) {
  const rule = SEED_SAFETY[code]; if (!rule) return row;
  if (row.safety_rules == null || String(row.safety_rules).trim() === '') return Object.assign({}, row, { safety_rules: rule });
  return row; // الأدمن كتب نص مختلف قبل كده — ما نلمسهوش
}

assert(seedRow({ code: 'HAZMAT', safety_rules: null }, 'HAZMAT').safety_rules === SEED_SAFETY.HAZMAT, 'عمود فاضي — التعبئة الافتراضية بتتحط');
assert(seedRow({ code: 'HAZMAT', safety_rules: '' }, 'HAZMAT').safety_rules === SEED_SAFETY.HAZMAT, 'عمود فاضي (سلسلة فاضية) — بتتحط');
assert(seedRow({ code: 'HAZMAT', safety_rules: 'نص الأدمن الخاص' }, 'HAZMAT').safety_rules === 'نص الأدمن الخاص', 'الأدمن كتب نص قبل كده — مايتبدلش');
assert(seedRow({ code: 'GENERAL', safety_rules: null }, 'GENERAL').safety_rules == null, 'نوع مالوش قاعدة افتراضية — يفضل فاضي');

// محاكاة حفظ POST /cargo: لو body.safety_rules موجود يحدّث، لو فاضي من الفورم يحافظ على القديم
function saveCargo(existing, body) {
  const safety = String(body.safety_rules || '').trim().slice(0, 500) || null;
  return safety != null ? safety : (existing.safety_rules || null);
}
assert(saveCargo({ safety_rules: 'قديم' }, { safety_rules: 'جديد' }) === 'جديد', 'الأدمن كتب نص جديد — بيتحفظ');
assert(saveCargo({ safety_rules: 'قديم' }, {}) === 'قديم', 'الفورم بعت من غير الحقل — القديم يفضل زي ما هو');
assert(saveCargo({ safety_rules: null }, { safety_rules: '   ' }) === null, 'مسافات بس — يتاخد كـ فاضي (null)');

if (process.exitCode) { console.error('TRACE FAILED'); } else { console.log('TRACE OK — كل الحالات طابقت المتوقع'); }
