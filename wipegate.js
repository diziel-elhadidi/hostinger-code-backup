'use strict';
// wipegate.js — UJ-ADMIN-09 (٢١ ديسمبر ٢٠٢٦): بوابة تصفير بيانات التشغيل.
//
// تصفير التشغيل إجراء لا رجعة فيه، فمش بيمشي بتأكيد واحد:
//   (١) مدير النظام بس.
//   (٢) كلمة مرور الحساب (reauth) — النداء اللي فوقنا بيعملها.
//   (٣) توكن التأكيد الحرفي (زي الـCLI بالحرف).
//   (٤) عبارة عربية مكتوبة بالإيد: «تصفير التشغيل».
// الـ(٢) و(٣) و(٤) تلات تأكيدات مستقلة، وكل محاولة بتتسجل في التدقيق قبل التنفيذ.
//
// الموديول نقي (مفيش require) عشان يتختبر من غير قاعدة بيانات.
const CONFIRM_TOKEN = 'I-CONFIRM-WIPE-OPERATIONAL-KEEP-REFERENCE';
const CONFIRM_PHRASE = 'تصفير التشغيل';

const norm = (s) => String(s == null ? '' : s).replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim();

function check(u, body, reauthOk) {
  const b = body || {};
  const role = String((u && u.role) || '');
  if (role !== 'admin') return { ok: false, status: 403, msg: 'تصفير بيانات التشغيل لمدير النظام فقط' };
  if (!reauthOk) return { ok: false, status: 403, msg: 'الإجراء ده محتاج كلمة مرور حسابك للتأكيد' };
  if (String(b.confirm || '') !== CONFIRM_TOKEN) return { ok: false, status: 400, msg: 'توكن التأكيد الأول غلط — لا تصفير' };
  if (norm(b.phrase) !== norm(CONFIRM_PHRASE)) return { ok: false, status: 400, msg: 'اكتب «' + CONFIRM_PHRASE + '» في خانة التأكيد التاني — لا تصفير' };
  return { ok: true };
}

module.exports = { CONFIRM_TOKEN, CONFIRM_PHRASE, check, norm };
