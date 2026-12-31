'use strict';
// DEF-192 (2026-12-31): مطابقة العربية للطلب بقت بالحمولة الصافية مش بالاسمية.
//   الحمولة الاسمية (trucks.tons) رقم تسجيلي في ملف العربية، واللي الكبري والمحاور بتسمح بيه فعلاً هو الصافي
//   = إجمالي وزن النوع − الوزن الفارغ (meta.truckSpecs: gross_kg − empty_kg = max_load_kg).
//   فلما الاسمي أعلى من الصافي، المطابقة لازم تاخد الصافي — وإلا عربية ٤٠ طن اسمي بتتقبل طلب ٣٥ طن
//   وهي فعليًا مسموح لها ٣١ طن بس، والعميل بيدفع نقلة هتتوقف على الكبري أو تتحمّل غرامة تجاوز.
//   نوع مالوش مواصفة مسجّلة ⇒ بنرجع للاسمي (بيانات ناقصة مش رفض — نفس قاعدة loadGuard في portal.js).
const M = require('./meta');

function specs(lists) {
  try { return M.truckSpecs(lists) || {}; } catch (e) { return {}; }   // مواصفات تالفة ما توقفش المطابقة
}

// الصافي بالطن من مواصفة النوع، أو null لو النوع مالوش صافي مسجّل
function netOf(spec) {
  const kg = spec && Number(spec.max_load_kg) > 0 ? Number(spec.max_load_kg) : null;
  return kg ? Math.round(kg / 10) / 100 : null;
}

// نفس تحويل compute.N بالظبط (+v): «40,000» أو «18,5» مش أرقام ⇒ مجهولة، مش تتفسّر غلط.
// (شيل الفواصل هنا كان هيقرا «18,5» = 185 طن — سعة مزيّفة في اتجاه الخطر.)
function nominalOf(truck) {
  const raw = String((truck && truck.tons) == null ? '' : truck.tons).trim();
  if (raw === '') return null;
  const n = +raw;
  return n > 0 ? n : null;
}

// السعة اللي بنطابق بيها: الأقل بين الاسمي والصافي؛ ولو واحد منهم بس مسجّل بنستخدمه؛ ولو مفيش حاجة ⇒ null (ما تتقصّاش)
function capTons(truck, specsMap) {
  const nom = nominalOf(truck);
  const sp = (specsMap || {})[String((truck && truck.type) || '').trim()] || null;
  const net = netOf(sp);
  if (net == null) return nom;
  if (nom == null) return net;
  return Math.min(nom, net);
}

module.exports = { specs, netOf, nominalOf, capTons };
