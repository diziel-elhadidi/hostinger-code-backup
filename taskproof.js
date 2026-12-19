'use strict';
// taskproof.js — بوابة: البند مش بيدخل «بانتظار الاعتماد» من غير إثبات مرفوع.
// 2026-12-19 (طلب المالك): كانت تحذير شكلي على الكارت — بقت بوابة على السيرفر بترفض بـ400.
function block(ex, patch) {
  const to = String((patch && patch.status) || '').trim();
  const GUARDED = ['بانتظار الاعتماد', 'تم التنفيذ — بانتظار التوثيق'];
  if (!GUARDED.includes(to)) return null;
  const proof = String(patch && patch.proof_url != null ? patch.proof_url : ((ex && ex.proof_url) || '')).trim();
  if (proof) return null;
  return { status: 400, message: 'البند مش هيدخل «' + to + '» من غير إثبات: ارفع لينك الدليل أو الملف الأول.' };
}
module.exports = { block };
