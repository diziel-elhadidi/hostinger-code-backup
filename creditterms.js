'use strict';
// بند ٤١٣ — بلوك الآجل والقسط للستاف بس.
// القاعدة (قرار محمد ٣١ ديسمبر ٢٠٢٦ — «ايوا مايظهرش ميزه ليه»): **الشركة** هي اللي بتفتح التقسيط،
// وشروطه (آجل/قسط · أيام الآجل · عدد الأقساط · ميعاد الصرف) بتتكتب في إعدادات الطلب.
// مفيش طلب من العميل ومفيش ميزة ظاهرة له — الباب اللي كان بيخليه يطلب اتشال.
// اللي بيحدد الشروط: ستاف عنده صلاحية credit_terms بس. أي حد تاني بيترفض برسالة.
// الصلاحية في جدول caps (caps.js) زي أي قدرة تانية — والافتراضي لأدوار الماليات والإدارة.
const DEFAULT_ROLES = ['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant'];   // قرار محمد ١٨ ديسمبر: مدير المبيعات اتشال — السيلز بيطلب مش بيحدد
const NON_STAFF = ['portal', 'driver', 'agent', 'applicant', 'reviewer'];
const CAP = 'credit_terms';
const CREDIT_RE = /آجل|اجل|credit|تقسيط|قسط|days/i;
// الحقول اللي بتغيّر شروط الآجل/القسط
const FIELDS = ['credit_kind', 'credit_days', 'installment_count', 'installment_plan', 'pay_terms'];

// الحقول اللي فعلاً بتفرض آجل/قسط في التغيير ده (القيم الفاضية أو الكاش مش داخلة)
function gatedFields(patch) {
  const hits = [];
  for (const k of FIELDS) {
    if (!patch || !(k in patch)) continue;
    const v = patch[k];
    if (v == null || String(v).trim() === '') continue;
    if (k === 'credit_kind') { if (/آجل|قسط/.test(String(v))) hits.push(k); continue; }
    if (k === 'pay_terms') { if (CREDIT_RE.test(String(v))) hits.push(k); continue; }
    if (k === 'credit_days' || k === 'installment_count') { if (Number(v) > 0) hits.push(k); continue; }
    if (k === 'installment_plan') { hits.push(k); continue; }
  }
  return hits;
}

function roleOf(u) {
  try { const R = require('./roles'); const v = R.view(u); return String((v && v.role) || ''); } catch (e) { return String((u && u.role) || ''); }
}

// هل الحساب ده يقدر يحدد آجل/قسط؟
function canSet(u) {
  if (!u || !u.username) return { ok: false, status: 401, code: 'no_user', message: 'يجب تسجيل الدخول.' };
  const role = roleOf(u);
  if (NON_STAFF.includes(role)) return { ok: false, status: 403, code: 'staff_only', message: 'الآجل والقسط للستاف بس. شروط الدفع والتقسيط بتتحدد من الشركة على الطلب — كلّم الشركة لو محتاج آجل أو أقساط.' };
  if (DEFAULT_ROLES.includes(role)) return { ok: true, role, via: 'role' };
  let cap = false;
  try { cap = !!require('./caps').can(u, CAP); } catch (e) { cap = false; }
  if (cap) return { ok: true, role, via: 'cap' };
  return { ok: false, status: 403, code: 'no_permission', message: 'مفيش صلاحية «آجل/قسط» على حسابك (credit_terms). اطلبها من المالك، أو خلّي السداد كاش/عند التسليم.' };
}

// بوابة على الحقول: بترجع null لو مفيش آجل/قسط اتغيّر، أو {status,message} لو ممنوع.
function guardPatch(u, patch) {
  const keys = gatedFields(patch);
  if (!keys.length) return null;
  const r = canSet(u);
  if (r.ok) return null;
  return { status: r.status, message: r.message + ' (الحقول: ' + keys.join('، ') + ')' };
}
const guardBody = (u, body) => guardPatch(u, body || {});

module.exports = { CAP, FIELDS, DEFAULT_ROLES, NON_STAFF, canSet, guardPatch, guardBody, gatedFields, roleOf };
