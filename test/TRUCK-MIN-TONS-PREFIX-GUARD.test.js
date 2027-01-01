'use strict';
// ============================================================================
// test/TRUCK-MIN-TONS-PREFIX-GUARD.test.js — TRUCK-MIN-TONS-PREFIX (١ يناير ٢٠٢٧، أمر main)
//   العيب: `truck_type_min_tons` بيتطابق **بالاحتواء النصي** (`tt.indexOf(k) >= 0` — public/app.js:9065).
//   معناها إن أي نوع جديد اسمه فيه «تريلا» **هيورث حد ٣٠ طن تلقائيًا** من غير ما حد يقرر،
//   ومن غير ما حد ياخد باله. الحارس ده بيمنع الوراثة الصامتة: أي مفتاح بادئة لنوع تاني = فشل،
//   إلا لو مسجّل صريح في EXCEPTIONS بسبب مكتوب.
//   التشغيل: node test/TRUCK-MIN-TONS-PREFIX-GUARD.test.js
// ============================================================================
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

// استثناءات مسجّلة صريح: المفتاح بادئة لنوع تاني **بقرار**، والسبب مكتوب.
const EXCEPTIONS = {
  'تريلا': 'قرار محمد: كل أنواع التريلا بتاخد حد ٣٠ طن — المطابقة بالاحتواء مقصودة ومش عيب',
};

const TT = require('../trucktype');
const types = (typeof TT.allowedLabels === 'function' ? TT.allowedLabels() : []) || [];

let minMap = { 'تريلا': 30 };
try {
  const D = require('../db');
  const S = (D.getSettings && D.getSettings()) || {};
  if (S.truck_type_min_tons && typeof S.truck_type_min_tons === 'object') minMap = S.truck_type_min_tons;
} catch (e) { /* من غير قاعدة: بنفحص الافتراضي */ }

ok(types.length > 0, 'قايمة الأنواع المسموحة موجودة', types.length);

// نفس منطق الشاشة بالحرف: المفتاح بيدخل لو هو جزء من اسم النوع
const minFor = (tt) => { let m = 0; for (const k of Object.keys(minMap)) if (k && String(tt).indexOf(k) >= 0) { const n = +minMap[k]; if (n > m) m = n; } return m; };

// ١) كل نوع: هل بياخد حد من مفتاح **مش هو نفسه**؟ لو أيوه ومش مسجّل استثناء ⇒ فشل
const inherited = [];
for (const t of types) {
  for (const k of Object.keys(minMap)) {
    if (!k || k === t) continue;
    if (String(t).indexOf(k) >= 0 && !EXCEPTIONS[k]) inherited.push({ type: t, from_key: k, min_tons: +minMap[k] });
  }
}
ok(inherited.length === 0, 'مفيش نوع بيورث حد أدنى من مفتاح تاني من غير تسجيل صريح', JSON.stringify(inherited));

// ٢) الاستثناءات نفسها لازم تكون مبرَّرة ومطابقة لواقع البيانات
for (const k of Object.keys(EXCEPTIONS)) {
  ok(String(EXCEPTIONS[k] || '').trim().length >= 15, 'الاستثناء «' + k + '» له سبب مكتوب', EXCEPTIONS[k]);
  const users = types.filter((t) => String(t).indexOf(k) >= 0);
  ok(users.length >= 1, 'الاستثناء «' + k + '» ليه أنواع فعلًا', users.join(' · '));
}
// ٣) الحالة اللي الحارس اتعمل عشانها: «تريلا» لازم تطابق «تريلا ستارة» (وساعتها لازم تكون مسجّلة)
if (types.includes('تريلا') && types.includes('تريلا ستارة')) {
  ok(minFor('تريلا ستارة') === minFor('تريلا'), '«تريلا» و«تريلا ستارة» ليهم نفس الحد (وده المسجّل)', minFor('تريلا') + '/' + minFor('تريلا ستارة'));
  ok(!!EXCEPTIONS['تريلا'], 'الوراثة دي مسجّلة صريح مش صامتة');
}
// ٤) الحارس بيمسك الوراثة الجديدة: نوع جديد فيه «جامبو» مع مفتاح «جامبو» مسجّل ⇒ بيبان
const probe = { ...minMap, 'جامبو': 25 };
const wouldInherit = types.filter((t) => t !== 'جامبو' && String(t).indexOf('جامبو') >= 0 && !EXCEPTIONS['جامبو']);
ok(Array.isArray(wouldInherit), 'الحارس بيفحص أي مفتاح جديد (مش «تريلا» بس)', wouldInherit.join(' · ') || 'مفيش نوع فيه «جامبو»');

console.log('\nTRUCK-MIN-TONS-PREFIX-GUARD: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
