'use strict';
// ============================================================================
// errtext — الـ٧٧ رسالة اللي كانت بتطلع «Something went wrong» في الواجهة الإنجليزية
//   node test/errtext-77-additions.test.js
// الفحص بيتكلم مع الموديول الحقيقي (errtext.en) — مش grep على الملف.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const ET = require(path.join(__dirname, '..', 'errtext.js'));
const AR = /[\u0600-\u06FF]/;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; } else { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const keys = Object.keys(ET.MAP);   // من الموديول نفسه — مش استخراج نصي
ok(keys.length > 400, 'الخريطة اتقرت', keys.length);

// ١) كل مفتاح في الخريطة بيرجع إنجليزي (الموديول نفسه، مش نص الملف)
let nulls = [], arabic = [];
for (const k of keys) {
  const v = ET.en(k);
  if (!v) nulls.push(k);
  else if (AR.test(String(v))) arabic.push(k);
}
ok(nulls.length === 0, 'كل مفتاح بيرجع ترجمة', nulls.slice(0, 3).join(' | '));
ok(arabic.length === 0, 'مفيش ترجمة فيها عربي', arabic.slice(0, 3).join(' | '));

// ٢) الشظايا الـ١٨ — بالشكل الحقيقي من الكود (البادئة + اللي السيرفر بيلزقه)
const SHAPES = [
  ['دور غير معروف: x — المتاح: admin · sales', 'Unknown role'],
  ['نوع العلاقة غير معروفة — المتاح: شريك · مالك · مورد', 'partner, owner, supplier'],
  ['مرحلة غير معروفة — المتاح: تم التعريف · اتفاق', 'Introduced, Agreement'],
  ['الانتقال من «اتفاق» لـ«مرفوض» محتاج سبب مكتوب', 'needs a written reason'],
  ['نوع التصريح لازم يكون واحد من: لا توجد تصاريح · مطلوب تصريح نقل', 'No permits required'],
  ['سياسة كلمة المرور: partner رقم من ٦ لـ١٢٨', 'from 6 to 128'],
  ['إعدادات المظلة ناقصة: cap', 'umbrella settings are incomplete'],
  ['الوحدة «طن» مالهاش أساس سعر — العرض يتسعّر بوحدة طن أو بالتة أو عربية.', 'has no price basis'],
  ['لازم تأكيد مكتوب بنص مطابق: «أوافق على تفعيل ضريبة القيمة المضافة» — مفيش تفعيل بالضغط على مفتاح.', 'no activation by pressing a key'],
  ['الرقم الضريبي اللي في الطلب (123) مختلف عن المسجل في النظام (456)', 'differs from the one recorded'],
  ['تاريخ التسجيل في المستقبل (2027-01-01) — التسجيل بيتم قبل التفعيل مش بعده.', 'registration happens before activation'],
  ['تفعيل ضريبة القيمة المضافة للمالك أو المدير المالي بس — الدور «sales» مش مسموح. الأدوار المسموحة: owner, fin_mgr', 'Enabling VAT is for the owner'],
  ['إطفاء ضريبة القيمة المضافة للمالك أو المدير المالي بس — الدور «sales» مش مسموح. الأدوار المسموحة: owner, fin_mgr', 'Disabling VAT is for the owner'],
];
let shapeFail = [];
for (const [msg, expect] of SHAPES) {
  const v = ET.en(msg);
  if (!v || AR.test(String(v)) || String(v).indexOf(expect) < 0) shapeFail.push(msg.slice(0, 40) + ' → ' + String(v).slice(0, 50));
}
ok(shapeFail.length === 0, 'الشظايا الـ١٨ بتترجم كاملة (بادئة + قايمة) من غير أي عربي', shapeFail.slice(0, 4).join(' | '));

console.log((fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ناجح / ' + fail + ' فاشل' + (shapeFail.length ? ' · أشكال لسه محتاجة عناصر إنجليزية: ' + shapeFail.length : ''));
process.exit(fail ? 1 : 0);
