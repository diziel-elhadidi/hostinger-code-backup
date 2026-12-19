'use strict';
// taskproof.js — بوابات الانتقال على المهام: الغلط يتمنع في السيرفر، مش في الشاشة.
// 2026-12-19 (قرار المالك):
//   • «قيد التنفيذ» من غير خطة (plan_steps) = مرفوض.
//   • «قيد التنفيذ» من غير مُكلَّف بشري أو وكيل بالاسم = مرفوض.
//   • أي تنفيذ (قيد التنفيذ / تم التنفيذ / بانتظار الاعتماد) من غير رقم بند ضمن خطة = مرفوض.
//   • «تم التنفيذ — بانتظار التوثيق» أو «بانتظار الاعتماد» من غير دليل (proof_url) أو مكان توثيق (proof_location) = مرفوض.
const GATE_DONE = ['بانتظار الاعتماد', 'تم التنفيذ — بانتظار التوثيق'];
const GATE_RUN = ['قيد التنفيذ', 'تم التنفيذ — بانتظار التوثيق', 'بانتظار الاعتماد'];
const REQ7 = ['req_text', 'sec_audience', 'sec_sensitive', 'sec_level', 'close_criteria', 'target_output', 'target_receiver'];   // 2026-12-19: الحقول السبعة إلزامية عند التنفيذ/الإغلاق بس
function pick(patch, ex, key) {
  return String((patch && patch[key] != null) ? patch[key] : ((ex && ex[key]) || '')).trim();
}
function block(ex, patch) {
  const to = String((patch && patch.status) || '').trim();
  // 2026-12-19 (قاعدة «ما تتنفذش مهام بدون رقم بند ضمن خطة»): التنفيذ نفسه ممنوع لو المهمة مش بند خطة برقم
  if (GATE_RUN.includes(to)) {
    const sno = pick(patch, ex, 'sheet_item_no');
    const ak = pick(patch, ex, 'auto_key');
    if (!sno || !/^plan:/.test(ak)) return { status: 400, message: 'مفيش تنفيذ لمهمة من غير رقم بند ضمن خطة' };
    const miss = REQ7.filter((k) => !pick(patch, ex, k));
    if (miss.length) return { status: 400, message: 'المهمة ناقصة ' + miss.length + ' حقول قبل ما تبدأ: ' + miss.join('، ') };
  }
  if (to === 'قيد التنفيذ') {
    if (!pick(patch, ex, 'plan_steps')) return { status: 400, message: 'المهمة مش هتتحرك لـ«قيد التنفيذ» من غير خطة: اكتب خطوات التنفيذ (plan_steps) الأول.' };
    // 2026-12-19 (قاعدة المالك): مفيش مهمة تبدأ من غير المُكلَّف — موظف بالاسم أو وكيل، مش none ولا تسمية قسم
    const asg = pick(patch, ex, 'assignee');
    const aty = String((patch && patch.assignee_type != null) ? patch.assignee_type : ((ex && ex.assignee_type) || '')).trim();
    if (!asg || !['human', 'agent'].includes(aty)) return { status: 400, message: 'مفيش مهمة تبدأ من غير المُكلَّف اللي هيقوم بيها' };
    return null;
  }
  if (!GATE_DONE.includes(to)) return null;
  // 2026-12-19 (قاعدة «اللي يخلص وثّقه»): الانتقال لـ«تم التنفيذ» لازم يكون معاه دليل مسجل في task_proofs
  if (to === 'تم التنفيذ — بانتظار التوثيق') {
    let n = 0;
    try { const d = (arguments[2] && arguments[2].db) ? arguments[2] : require('./db'); n = (d.db.prepare('SELECT COUNT(*) c FROM task_proofs WHERE task_code=?').get(String((ex && ex.code) || '')) || {}).c || 0; } catch (e) { n = 0; }
    if (!n) return { status: 400, message: 'مفيش دليل مسجّل على المهمة: البند مش هيتحرك لـ«تم التنفيذ — بانتظار التوثيق» غير بعد ما تضيف دليل في قسم «الأدلة».' };
  }
  if (!pick(patch, ex, 'proof_url')) return { status: 400, message: 'البند مش هيدخل «' + to + '» من غير إثبات: ارفع لينك الدليل أو الملف الأول.' };
  if (!pick(patch, ex, 'proof_location')) return { status: 400, message: 'البند مش هيدخل «' + to + '» من غير مكان توثيق: اكتب مكان حفظ الدليل (proof_location) الأول.' };
  return null;
}
module.exports = { block };
