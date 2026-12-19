'use strict';
// taskproof.js — بوابات الانتقال على المهام: الغلط يتمنع في السيرفر، مش في الشاشة.
// 2026-12-19 (قرار المالك):
//   • «قيد التنفيذ» من غير خطة (plan_steps) = مرفوض.
//   • «تم التنفيذ — بانتظار التوثيق» أو «بانتظار الاعتماد» من غير دليل (proof_url) أو مكان توثيق (proof_location) = مرفوض.
const GATE_DONE = ['بانتظار الاعتماد', 'تم التنفيذ — بانتظار التوثيق'];
function pick(patch, ex, key) {
  return String((patch && patch[key] != null) ? patch[key] : ((ex && ex[key]) || '')).trim();
}
function block(ex, patch) {
  const to = String((patch && patch.status) || '').trim();
  if (to === 'قيد التنفيذ') {
    if (!pick(patch, ex, 'plan_steps')) return { status: 400, message: 'المهمة مش هتتحرك لـ«قيد التنفيذ» من غير خطة: اكتب خطوات التنفيذ (plan_steps) الأول.' };
    return null;
  }
  if (!GATE_DONE.includes(to)) return null;
  if (!pick(patch, ex, 'proof_url')) return { status: 400, message: 'البند مش هيدخل «' + to + '» من غير إثبات: ارفع لينك الدليل أو الملف الأول.' };
  if (!pick(patch, ex, 'proof_location')) return { status: 400, message: 'البند مش هيدخل «' + to + '» من غير مكان توثيق: اكتب مكان حفظ الدليل (proof_location) الأول.' };
  return null;
}
module.exports = { block };
