'use strict';
// مصدر واحد لتطبيع أدوار المستخدمين وفحصها.
// السبب: 242 مقارنة دور خام في الكود (server.js 72، scope.js 29، assist.js 19، ...).
// لو الدور وصل خام (sales_mgr / سيلز / مسافات / حروف كبيرة) المقارنة بتفشل،
// وفي scope.js كان هذا الفشل يتحول إلى «حساب نظام» = يرى كل شيء (fail-open).
const BASE = ['privacy_officer', 'admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr', 'data'];
const LEAD = { sales_mgr: 'sales', ops_mgr: 'operations', acc_mgr: 'accountant', fleet_mgr: 'data' };
const ALIAS = {
  'سيلز': 'sales', 'مبيعات': 'sales', 'موظف مبيعات': 'sales', 'salesman': 'sales', 'sales_rep': 'sales', 'sales_agent': 'sales', 'salesperson': 'sales',
  'أوبريشن': 'operations', 'اوبرشن': 'operations', 'تشغيل': 'operations', 'موظف تشغيل': 'operations', 'ops': 'operations', 'oper': 'operations', 'operation': 'operations',
  'محاسب': 'accountant', 'حسابات': 'accountant', 'acc': 'accountant', 'accounting': 'accountant',
  'مدير مالي': 'fin_mgr', 'مالي': 'fin_mgr', 'finance': 'fin_mgr', 'finance_manager': 'fin_mgr', 'financial_manager': 'fin_mgr',
  'أدمن': 'admin', 'ادمن': 'admin', 'administrator': 'admin', 'مدير النظام': 'admin',
  'تنفيذي': 'executive', 'المدير التنفيذي': 'executive', 'exec': 'executive',
  'بيانات': 'data', 'مسؤول بيانات': 'data', 'data_entry': 'data', 'fleet': 'data',
  'مدير مبيعات': 'sales_mgr', 'مدير تشغيل': 'ops_mgr', 'مدير حسابات': 'acc_mgr',
  'مدير الموردين': 'fleet_mgr', 'مدير أسطول': 'fleet_mgr', 'مدير الاسطول': 'fleet_mgr',
};
function clean(r) {
  return String(r == null ? '' : r).trim().toLowerCase()
    .replace(/[\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s\-]+/g, '_');
}
const AMAP = new Map();
for (const k of Object.keys(ALIAS)) AMAP.set(clean(k), ALIAS[k]);
// يرجع { role: الدور الأساسي, lead: مدير قسم, full: المسجَّل, known: من الأدوار المعروفة }
function normalizeRole(role) {
  const full = role == null ? '' : String(role);
  const c = clean(full);
  let base = AMAP.get(c) || c;
  let lead = false;
  if (LEAD[base]) { lead = true; base = LEAD[base]; }
  return { role: base, lead, full, known: BASE.includes(base) };
}
// نسخة من المستخدم بدور مطبَّع — من غير تعديل الأصل. تُخزَّن مرة واحدة على النسخة.
function view(u) {
  if (!u) return u;
  if (u.__roleview) return u;
  const src = String(u.role == null ? '' : u.role);
  if (u.__rv && u.__rvSrc === src) return u.__rv;          // نفس المستخدم بنفس الدور: لا نسخة جديدة كل سطر
  const n = Object.assign({}, u);
  const r = normalizeRole(u.role);
  n.role_full = u.role_full || u.role;
  n.role = r.role;
  n.lead = !!(r.lead || u.lead);
  Object.defineProperty(n, '__roleview', { value: true, enumerable: false });
  try {
    Object.defineProperty(u, '__rv', { value: n, enumerable: false, configurable: true });
    Object.defineProperty(u, '__rvSrc', { value: src, enumerable: false, configurable: true });
  } catch (e) { /* كائن مقفول: من غير كاش */ }
  return n;
}
// hasRole(u, 'sales') أو hasRole(u, ['sales','accountant']) — يقبل الدور الخام أو المطبَّع
function hasRole(u, ...roles) {
  const v = view(u); if (!v) return false;
  const want = roles.flat().filter(Boolean).map(clean);
  if (!want.length) return false;
  return want.includes(clean(v.role_full)) || want.includes(clean(v.role)) || (v.lead && want.includes(clean(v.role) + '_mgr'));
}
// ---------- إغلاق fail-open: أي دور غير معروف = صفر صلاحية، والاستثناءات بالاسم ----------
const EXT = ['portal', 'driver', 'agent'];        // بوابة: ملكية الطرف بس
const NAMED = ['reviewer'];                       // مراجع مستقل: قراءة بس
const KNOWN = new Set([...BASE, ...Object.keys(LEAD), ...EXT, ...NAMED]);
function isKnown(role) { return KNOWN.has(clean(role)); }
function isReviewer(u) {
  const v = view(u); if (!v) return false;
  return clean(v.role_full || '') === 'reviewer' || clean(v.role || '') === 'reviewer';
}
// دور مسجَّل وغير موجود في القائمة المعروفة → يُعامل كصفر صلاحية (لا «حساب نظام»)
function isUnknown(u) {
  const v = view(u); if (!v || v.id == null) return false;
  if (isReviewer(v)) return false;
  return !KNOWN.has(clean(v.role_full || '')) && !KNOWN.has(clean(v.role || ''));
}
// 2026-12-17: role_full ليس عمودًا في users — يُحسب في view(). أي قراءة مباشرة
// بترجع undefined وتفشل بصمت. الدالة دي المصدر الوحيد للقراءة.
const fullRole = (u) => String((u && (u.role_full || u.role)) || '');

// 2026-12-18 (بند ٣١٠): الأدوار الأربعة دي متعطّلة من شاشة المستخدمين.
// «عرض فقط بدون حذف صف»: الحسابات القائمة ما تتلمسش، والجديد ما يتسندش.
const DISABLED_ROLES = ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr'];
const isDisabledRole = (r) => DISABLED_ROLES.includes(clean(r));

module.exports = { DISABLED_ROLES, isDisabledRole, fullRole, normalizeRole, view, hasRole, clean, BASE, LEAD, ALIAS, EXT, NAMED, KNOWN, isKnown, isReviewer, isUnknown };
