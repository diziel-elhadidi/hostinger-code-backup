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
// OPS-MGR-ROLE-FULL-COMPARISONS (٢ يناير ٢٠٢٧، قرار main): مدير التشغيل (ops_mgr) بيتطبّع لـoperations + lead
//   في normalizeRole/scope.norm، فأي قايمة فيها 'ops_mgr' وبتتقارن بـu.role عمرها ما هتطابق —
//   الشاشة تتفتح للورق والصلاحية مش شغالة. القايمة هنا بتتقارن بالدور المطبَّع **وبالدور المسجَّل** مع بعض.
function isOpsMgr(u) { try { return clean(fullRole(u)) === 'ops_mgr'; } catch (e) { return false; } }
function roleIn(u, list) {
  if (!u || !Array.isArray(list)) return false;
  const v = view(u) || {};
  const norm = clean(v.role), full = clean(v.role_full || fullRole(u));
  for (const x of list) { const c = clean(x); if (c && (c === norm || c === full)) return true; }
  return false;
}

// 2026-12-18 (بند ٣١٠): الأدوار الأربعة دي متعطّلة من شاشة المستخدمين.
// «عرض فقط بدون حذف صف»: الحسابات القائمة ما تتلمسش، والجديد ما يتسندش.
const DISABLED_ROLES = ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr'];
const isDisabledRole = (r) => DISABLED_ROLES.includes(clean(r));

// H12 (مأخوذ من 6ea81b00 — كان على dev-37 ومحدش دمجه): الصلاحيات من الدور الأصلي (role_full) لمدير القسم،
// والدور المحوَّل (role) للسلوك التشغيلي بس. متحكّم فيه بإعداد perm_by_role_full (الافتراضي مقفول).
function gateOn() { try { return require('./flags').flagOn(require('./db').getSettings().perm_by_role_full); } catch (e) { return false; } }
function gateRole(u, on) {
  const v = view(u);
  // ٢٢ ديسمبر ٢٠٢٦: مفيش دور = مفيش صلاحية (رفض)، بس «مش قادر أحدد» بيتسجل كخطأ مش كرفض صامت.
  if (!v) { try { require('./orgteam').logUnresolved(u, 'gateRole:null', {}); } catch (e) {} return ''; }
  // ٢٢ ديسمبر ٢٠٢٦: view() بترجّع كائن دائمًا، فالحالة الحقيقية «الدور اتحوّل لسلسلة فاضية» = مش قادر أحدد.
  // صاحب الحساب مستثنى (بيعدّي من isPrincipal مش من الدور) عشان ما يتسجلش خطأ كل نداء.
  if (!v.role) {
    let principal = false;
    try { principal = require('./orgteam').isPrincipal(u) === true; } catch (e) {}
    if (!principal) { try { require('./orgteam').logUnresolved(u, 'gateRole', {}); } catch (e) {} }
    return '';
  }
  return (v.lead && (on === undefined ? gateOn() : on)) ? clean(v.role_full) : v.role;
}
// H12: الحارس الوحيد لصلاحيات الكيانات. مقفول = نفس السلوك القديم. شغّال = مدير القسم بدوره الكامل،
// والمنحة بتفتح العرض (read) أو التعديل (update) بس — الإنشاء والحذف مفيش منحة ليهم.
// ٢٢ ديسمبر ٢٠٢٦: server.js بينادي roles.allows في قرار الأقساط (بند ٤١٤) وهي ما كانتش موجودة هنا
// → TypeError = ٥٠٠ على POST /api/offers/<code>/installment-decision على برود.
// 2026-01-01 (UJ-IT-2 · UJ-ROLES-ALLOWS): allows() بتستخدمها التيستات بس — مفيش راوت بيناديها
// بعد ما مسار installment-decision اتشال (server.js:4578)، وserver.js فيه صفر نداء.
// مسجّلة في الشيت «كود ميت موثق» وما اتشالتش لأن test/roles-allows.test.js و
// test/uj-roles-allows.test.js بيعتمدوا عليها. أي راوت جديد يحتاجها يرجع يوصّلها بنفسه.
function allows(u, def, action) {
  const list = (def && def[action]) || []; const on = gateOn();
  if (list.includes(gateRole(u, on))) return true;
  const v = view(u); if (!on || !v || !v.lead) return false;
  const cap = action === 'read' ? 'view' : action === 'update' ? 'edit' : null; if (!cap) return false;
  const E = require('./meta').entities; const k = Object.keys(E).find(x => E[x] === def);
  return !!k && require('./perms').can(u, k, cap);
}

// DEF-185 (٢ يناير ٢٠٢٧ — أمر محمد النهائي): نطاق «آخر التعديلات» في اللوحة = سجل التدقيق.
//   نفس شرط راوت /api/audit بالحرف: الإدارة والمراجع المستقل بس. المصدر واحد للكود والتيست.
function seesAuditFeed(u) { try { return matches(u, ['admin', 'reviewer']); } catch (e) { return false; } }
// DEF-185: قسم المهمة (قايمة task_depts في meta) لكل دور — بيحدد نطاق «مهام الفريق» في /api/home.
//   الإدارة والتنفيذي = 'all' (نطاق الشركة). أي دور تاني = قسمه بس. دور مالوش قسم = null (مفيش قايمة فريق).
const TASK_DEPT = { sales: 'المبيعات والعملاء', operations: 'التشغيل', accountant: 'المالية والتحصيل', data: 'الأسطول', privacy_officer: 'حماية البيانات' };
function teamScope(u) {
  try {
    if (!u) return null;
    const v = view(u); if (!v) return null;
    if (matches(v, ['admin', 'executive'])) return 'all';
    return TASK_DEPT[clean(v.role)] || null;
  } catch (e) { return null; }
}

function matches(u, list) {
  const l = Array.isArray(list) ? list.map(clean) : [];
  if (!l.length) return false;
  const v = view(u) || {};
  const raw = clean(v.full || (u && u.role));
  const base = clean(v.role);
  const lead = clean((u && u.role) || '');
  if (base && l.indexOf(base) >= 0) return true;
  if (raw && l.indexOf(raw) >= 0) return true;
  if (lead && l.indexOf(lead) >= 0) return true;
  // مدير القسم (lead) بياخد القايمة اللي مكتوب فيها اسمه الخام — حتى لو اسمه وصل عربي
  // («مدير تشغيل»). التشغيل العادي (مش مدير) ما بياخدش قايمة مكتوب فيها ops_mgr.
  if (v.lead) {
    for (const x of l) { const n = normalizeRole(x); if (n.lead && clean(n.role) === base) return true; }
  }
  return false;
}

module.exports = { gateRole, gateOn, DISABLED_ROLES, isDisabledRole, fullRole, isOpsMgr, roleIn, normalizeRole, view, hasRole, clean, BASE, LEAD, ALIAS, EXT, NAMED, KNOWN, isKnown, isReviewer, isUnknown, matches, seesAuditFeed, TASK_DEPT, teamScope };
