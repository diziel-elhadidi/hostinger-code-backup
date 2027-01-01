'use strict';
// ============================================================================
// permissions.js — الجدول الواحد والدالة الواحدة للصلاحيات (أمر main، ١ يناير ٢٠٢٧)
//
// المشكلة اللي الملف ده بيقفلها: نفس السؤال («مين يقدر يعمل إيه؟») كان بيتجاوب في
// أكتر من مكان وبأكتر من شكل:
//   caps.js (صفوف منح) · perms.js (شاشة×فعل) · itperms.js (أقسام IT) · finpermit.js
//   (سلّم مالي) · partyroles.js (مصفوفة أدوار الطرف) · teamroles.js · vendorroles.js ·
//   compcaps.js · moneyroles.js (قوايم أدوار) · وشروط مكتوبة بالإيد جوه الراوترز.
//
// هنا: **جدول واحد** (TABLE) بيوصف كل صلاحية: مين بيمنحها، على إيه (النطاق)، وإيه دليلها
// في الكود الحالي (src). و**دالة واحدة** can(user, permission, scope) هي البوابة.
//
// قاعدتان ملزمتان من الأمر:
//   ١) السلوك الحالي مايتغيّرش. الجدول بيوصف اللي شغّال فعلًا. كل مسار تقييم هنا منقول
//      بالحرف من مكانه القديم، ومكتوب جانبه من فين. أي فرق بين الجدول والواقع = بند
//      في الشيت، مش تغيير صامت.
//   ٢) صفر شرط صلاحية مكتوب بالإيد بره الملف ده. الملفات القديمة بقت أغلفة رقيقة على can().
//
// شكل النداء:
//   can(u, 'screen:offers:view')                  ← صلاحية شاشة (قوايم meta)
//   can(u, 'screen:offers:write', {path:'perms'})  ← نفس المفتاح بمسار المنح الصريح
//   can(u, 'it:backup')                            ← قسم IT
//   can(u, 'fin:paylink')                          ← صلاحية مالية
//   can(u, 'party:fleet')                          ← صلاحية طرف (تطبيق الشريك)
//   can(u, 'money:approve')                        ← قايمة أدوار مالية
//   can(u, 'team:reports|daily_report')            ← دور فريق
//
// scope (اختياري): {path, entity, code, own, party, role}
//   path  = مسار التقييم لما يكون للمفتاح أكتر من مسار (role · perms · cap · it · fin · party ...)
//   own   = true ⇒ الصلاحية على صاحبها بس (نطاق الملكية)
//   role  = دور صريح بدل دور الحساب (لأسئلة «الدور ده يقدر؟» في التوثيق والتيست)
//
// explain(u, permission, scope) بيرجّع القرار مع سببه وكوده — منه بيتبني قسم التوثيق
// ورسايل الرفض، عشان الشرح والتنفيذ مايفترقوش.
// ============================================================================
// ---- مطبّعات كسولة (منع الدوران في الـrequire) ----
const RL = () => require('./roles');
const PR = () => require('./partyroles');
const META = () => require('./meta');
const DB = () => require('./db');   // كسول: meta.js بيحمّل moneyroles.js في الإقلاع، فأي require علوي هنا بيعمل دورة

const KINDS = ['screen', 'it', 'fin', 'party', 'portal', 'team', 'vendor', 'comp', 'money', 'admin'];

// ---- الماليات: القوايم انتقلت هنا من moneyroles.js بالحرف (نفس الترتيب ونفس الأعضاء) ----
// moneyroles.js بقى بيصدّرها من هنا — مصدر واحد، صفر تغيير في المحتوى.
const MONEY_ENTITIES = ['custody', 'ledger', 'shortages', 'rent_bills', 'tax_payments', 'expenses'];
const MONEY_LISTS = {
  APPROVE: ['admin', 'acc_mgr', 'fin_mgr'],
  READ: ['admin', 'acc_mgr', 'fin_mgr', 'executive'],
  PRICING: ['admin', 'fin_mgr'],
  FINANCE: ['admin', 'executive', 'accountant', 'fin_mgr'],
  TRANSFER_APPROVE: ['admin', 'executive', 'accountant', 'acc_mgr'],
  TRANSFER_SEE: ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr'],
  PAY_CHANNEL: ['admin', 'executive', 'accountant', 'acc_mgr', 'sales_mgr'],
  MONEY_2FA: ['admin', 'executive', 'fin_mgr', 'accountant', 'acc_mgr'],
};
// مفاتيح على مستوى الحساب مش الدور (partyroles.js: ACCOUNT_LEVEL) — منقولة بالحرف
const ACCOUNT_LEVEL = {
  accounts: { client: true, owner: true, supplier: true, agent: true, broker: true, driver: false },
  trusted: { client: true },
  owner: { owner: true, agent: true },
};
const EXPLICIT_PARTY = ['offers', 'fleet'];   // مع accounts: التلاتة اللي مش بتتفتح بالافتراضي

// ---- تسميات إنجليزية للكيانات (الجدول لازم يطلع عربي وإنجليزي) ----
const ENTITY_EN = {
  employees: 'Employees', parties: 'Parties (clients / suppliers / brokers / owners)', leads: 'Leads (CRM)',
  interactions: 'Client contact log', tenders: 'Tenders and big contracts', trailers: 'Trailers', trucks: 'Trucks',
  drivers: 'Drivers', offers: 'Requests and quotes (pre-ops)', operations: 'Executed operations',
  ledger: 'Accounts (collections / payments / manual dues)', supplier_change_requests: 'Truck supplier change requests',
  projects: 'Projects', project_members: 'Project team (per-project permission)', tasks: 'Tasks',
  advisor_deadlines: 'Personal deadlines (advisor)', expenses: 'General expenses', custody: 'Custody ledger',
  rent_bills: 'Rent bills', tax_payments: 'Tax payments', shortages: 'Shortages', incidents: 'Disputes and incidents',
  transport_plans: 'Transport plans', driver_moves: 'Driver moves between suppliers', partners: 'Partners',
  partner_shares: 'Partner share movements', partner_meetings: 'Partner meetings and decisions',
  partner_distributions: 'Partner profit distribution', partner_withdrawals: 'Partner withdrawals',
};
const ACTION_LABEL = {
  view: { ar: 'عرض', en: 'View' }, edit: { ar: 'تعديل', en: 'Edit' }, write: { ar: 'كتابة', en: 'Write' },
  create: { ar: 'إنشاء', en: 'Create' }, del: { ar: 'حذف', en: 'Delete' }, approve: { ar: 'اعتماد', en: 'Approve' },
};
const roleLabel = (r) => {
  try { const M = META(); const m = (M.ROLES || {})[r]; if (m) return { ar: String(m), en: String(r) }; } catch (e) { }
  return { ar: String(r), en: String(r) };
};

// ============================================================================
// الجدول
// ============================================================================
let _rows = null, _idx = null;

function build() {
  const out = [];
  const push = (r) => { if (r && r.key) out.push(r); };

  // ---- ١) شاشات الكيانات: المصدر قوايم meta.entities (read/create/update/del) ----
  // دليل السلوك: server.js:5236-5237 (البوابة المركزية لكل راوت كيان).
  let ents = {};
  try { ents = (META().entities || {}); } catch (e) { ents = {}; }
  for (const [e, def] of Object.entries(ents)) {
    const ar = String(def.title || e), en = ENTITY_EN[e] || e;
    const read = (def.read || []).slice(), create = (def.create || []).slice(), update = (def.update || []).slice(), del = (def.del || []).slice();
    const money = isMoneyEntity(e);
    push({ key: 'screen:' + e + ':view', kind: 'screen', entity: e, action: 'view', roles: read, default_path: 'role',
      reviewer_money: money, paths: ['role', 'perms', 'raw'], label_ar: ar + ' — عرض', label_en: en + ' — View', src: 'meta.js entities.' + e + '.read · server.js:5236' });
    push({ key: 'screen:' + e + ':write', kind: 'screen', entity: e, action: 'write', roles: uniq([...create, ...update]), default_path: 'role',
      paths: ['role', 'raw'], label_ar: ar + ' — كتابة', label_en: en + ' — Write', src: 'meta.js entities.' + e + '.create ∪ .update · server.js:5237' });
    push({ key: 'screen:' + e + ':create', kind: 'screen', entity: e, action: 'create', roles: create, default_path: 'role',
      paths: ['role', 'raw'], label_ar: ar + ' — إنشاء', label_en: en + ' — Create', src: 'meta.js entities.' + e + '.create' });
    push({ key: 'screen:' + e + ':del', kind: 'screen', entity: e, action: 'del', roles: del, default_path: 'role',
      paths: ['role', 'raw'], label_ar: ar + ' — حذف', label_en: en + ' — Delete', src: 'meta.js entities.' + e + '.del' });
    // مسار المنح الصريح (perms.can): نفس مفتاح الشاشة بمسار تاني — المالك، أو الأدمن (إلا الكتابة
    // على الكيانات المالية الستة)، أو صف منحة ساري. مفيش قايمة أدوار في المسار ده (زي القديم بالحرف).
    for (const a of ['edit', 'approve']) {
      push({ key: 'screen:' + e + ':' + a, kind: 'screen', entity: e, action: a, roles: [], default_path: 'perms',
        paths: ['perms', 'raw'], label_ar: ar + ' — ' + ACTION_LABEL[a].ar, label_en: en + ' — ' + ACTION_LABEL[a].en,
        src: 'perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار' });
    }
  }

  // ---- ٢) أقسام IT ----
  let itSec = {}, itOwnerOnly = [];
  try { const IT = require('./itperms'); itSec = IT.SECTIONS || {}; itOwnerOnly = IT.OWNER_ONLY || []; } catch (e) { itSec = {}; }
  for (const [k, l] of Object.entries(itSec)) {
    const ownerOnly = itOwnerOnly.includes(k);
    push({ key: 'it:' + k, kind: 'it', section: k, roles: ownerOnly ? [] : ['admin'], owner_only: ownerOnly, default_path: 'it',
      paths: ['it'], label_ar: 'IT — ' + String(l), label_en: 'IT — ' + k, src: 'itperms.js SECTIONS + OWNER_ONLY · has()' });
  }

  // ---- ٣) الصلاحيات المالية ----
  let finCaps = {};
  try { finCaps = require('./finpermit').CAPS || {}; } catch (e) { finCaps = {}; }
  for (const k of Object.keys(finCaps)) {
    push({ key: 'fin:' + k, kind: 'fin', capability: k, roles: finRoles(k), explicit: true, totp: true, default_path: 'fin',
      paths: ['fin'], label_ar: 'مالية — ' + k, label_en: 'Finance — ' + k, src: 'finpermit.js roleAllowed + permitRow + TOTP · check()' });
  }
  push({ key: 'fin:all', kind: 'fin', capability: 'all', roles: finRoles('all'), explicit: true, totp: true, default_path: 'fin',
    paths: ['fin'], label_ar: 'مالية — كل الصلاحيات', label_en: 'Finance — all capabilities', src: 'finpermit.js ALL · check()' });

  // ---- ٤) صلاحيات الطرف (تطبيق الشريك / البوابة) ----
  let matrix = {};
  try { matrix = PR().MATRIX || {}; } catch (e) { matrix = {}; }
  const accountLevel = ACCOUNT_LEVEL;
  const partyKeys = uniq(Object.keys(matrix.client || {}).concat(Object.keys(accountLevel)));
  const PARTY_EN = {
    driver_phone: 'See driver phone during trip', map: 'See truck position on map', request: 'Create a transport request',
    approve_truck: 'Approve or reject the proposed truck', fleet: 'Add trucks and drivers', quote: 'Reply to quote requests',
    offers: 'Pick a quote on the request', fuel_wallet: 'Fuel wallet: top up and see balance', approve_shipment: 'Approve the shipment (start trip)',
    accountant: 'Accountant: entries, expenses, maintenance payments', finance_read: 'Read all finances (no writes)',
    accounts: 'See accounts and prices', trusted: 'Trusted client (credit or instalments)', owner: 'Delegated account holder: manages his company team',
  };
  let permLabels = {};
  try { permLabels = require('./portal').PERM_LABELS || {}; } catch (e) { permLabels = {}; }
  for (const k of partyKeys) {
    push({ key: 'party:' + k, kind: 'party', perm: k, roles: Object.keys(matrix).filter((r) => roleHasIn(matrix, accountLevel, r, k)),
      account: !!accountLevel[k], explicit: ['fleet', 'offers', 'accounts'].includes(k), default_path: 'party', paths: ['party', 'matrix'],
      label_ar: String(permLabels[k] || k), label_en: PARTY_EN[k] || k, src: 'partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS' });
  }

  // ---- ٥) أدوار الفريق ----
  let teamDefs = {};
  try { teamDefs = require('./teamroles').DEFS || {}; } catch (e) { teamDefs = {}; }
  for (const [r, d] of Object.entries(teamDefs)) {
    for (const s of (d.screens || [])) {
      push({ key: 'team:' + r + ':' + s, kind: 'team', team_role: r, screen: s, roles: [r], default_path: 'team', paths: ['team'],
        label_ar: String(d.title || r) + ' — ' + s, label_en: r + ' — ' + s, src: 'teamroles.js DEFS.' + r + '.screens' });
    }
    push({ key: 'team:' + r + ':report', kind: 'team', team_role: r, screen: '*report', roles: [r], default_path: 'team', paths: ['team'],
      label_ar: String(d.title || r) + ' — تقرير مجدول', label_en: r + ' — scheduled report', src: 'teamroles.js DEFS.' + r + '.at' });
  }

  // ---- ٦) أدوار المورد/التاجر ----
  let vRoles = {};
  try { vRoles = require('./vendorroles').ROLES || {}; } catch (e) { vRoles = {}; }
  for (const [r, d] of Object.entries(vRoles)) {
    for (const p of (d.perms || [])) {
      push({ key: 'vendor:' + r + ':' + p, kind: 'vendor', vendor_role: r, perm: p, roles: [r], default_path: 'vendor', paths: ['vendor'],
        label_ar: String(d.label || r) + ' — ' + p, label_en: r + ' — ' + p, src: 'vendorroles.js ROLES.' + r + '.perms' });
    }
  }

  // ---- ٧) سقوف التعويضات ----
  push({ key: 'comp:cap:set', kind: 'comp', roles: ['admin', 'executive'], default_path: 'comp', paths: ['comp'],
    label_ar: 'سقوف التعويضات — تعديل', label_en: 'Compensation caps — set', src: 'compcaps.js ROLES' });

  // ---- ٨) القوايم المالية (moneyroles): مفتاح لكل قايمة، بنفس أعضائها ----
  const MONEY_ROWS = {
    'money:approve': ['APPROVE', 'اعتماد فلوس'], 'money:read': ['READ', 'قراءة الماليات'], 'money:pricing': ['PRICING', 'سلطة التسعير والخصومات'],
    'money:finance': ['FINANCE', 'رؤية كل الماليات'], 'money:transfer_approve': ['TRANSFER_APPROVE', 'اعتماد تحويل'], 'money:transfer_see': ['TRANSFER_SEE', 'رؤية التحويلات'],
    'money:pay_channel': ['PAY_CHANNEL', 'قناة دفع'],
  };
  for (const [key, [listName, ar]] of Object.entries(MONEY_ROWS)) {
    push({ key, kind: 'money', list: listName, roles: (MONEY_LISTS[listName] || []).slice(), default_path: 'money', paths: ['money'],
      label_ar: 'مالية — ' + ar, label_en: 'Money — ' + listName, src: 'permissions.js MONEY_LISTS (كانت moneyroles.js ' + listName + ')' });
  }

  // ---- ٩) بوابات إدارة كانت مكتوبة بالإيد في الراوترز (نفس القوايم بالحرف، مكانها هنا) ----
  const ADMIN_ROWS = [
    ['caps:manage', [], 'إدارة منح الصلاحيات (caps)', 'Manage permission grants (caps)', 'caps.js route — المالك وحده'],
    ['perms:manage', [], 'منح وسحب صلاحيات الشاشات', 'Grant and revoke screen permissions', 'perms.js grant/revoke — المالك وحده'],
    ['settings:write', ['admin', 'executive'], 'حفظ إعدادات النظام', 'Save system settings', 'server.js PUT /settings'],
    ['settings:credit_limit', ['admin'], 'حد الائتمان وأيام السماح', 'Credit limit and payment terms', 'server.js:723'],
    ['settings:tax_base', ['admin', 'sales', 'fin_mgr'], 'وعاء الضريبة على النقلة', 'VAT base on a trip', 'server.js:813'],
    ['supplier:classify', ['admin', 'executive'], 'تغيير تصنيف مورد عليه حركات مالية', 'Reclassify a supplier with money movements', 'server.js:946'],
    ['ops:locked_edit', ['admin'], 'تعديل نقلة مقفلة ماليًا', 'Edit a financially locked trip', 'server.js:1140'],
    ['ops:start', ['admin'], 'بدء الرحلة وتحريكها للسائق', 'Start a trip / move it to the driver', 'server.js:1151'],
    ['audit:export', ['admin'], 'تصدير سجل التدقيق', 'Export the audit log', 'server.js audit-export'],
    ['perms:doc:internal', ['admin', 'executive'], 'النسخة الداخلية من دليل الصلاحيات', 'Internal permissions guide', 'permdocs.js route'],
    ['vendor:admin:manage', ['admin', 'executive', 'data'], 'إدارة أدوار حسابات الموردين والتجار', 'Manage supplier/merchant account roles', 'vendorroles.js STAFF'],
  ];
  for (const [key, roles, ar, en, src] of ADMIN_ROWS) {
    push({ key, kind: 'admin', roles: roles.slice(), default_path: 'admin', paths: ['admin'],
      label_ar: 'إدارة — ' + ar, label_en: 'Admin — ' + en, src });
  }

  return out;
}

function uniq(a) { return [...new Set((a || []).filter(Boolean))]; }
function isMoneyEntity(e) { return MONEY_ENTITIES.includes(String(e)); }
function finRoles(cap) {
  try {
    const S = (DB().getSettings && DB().getSettings()) || {};
    const key = 'fin_roles_' + cap;
    const def = ['admin', 'executive', 'accountant', 'fin_mgr'];
    const list = Array.isArray(S[key]) ? S[key] : def;
    return list.slice();
  } catch (e) { return ['admin', 'executive', 'accountant', 'fin_mgr']; }
}
// نسخة حرفية من partyroles.js roleHas(): المصفوفة الأول، وبعدها مفاتيح مستوى الحساب.
function roleHasIn(matrix, accountLevel, role, key) {
  const m = matrix[role]; if (!m) return false;
  if (key in m) return m[key] === true;
  const a = accountLevel[key]; return !!(a && a[role] === true);
}

function rows() { if (!_rows) { _rows = build(); _idx = new Map(); for (const r of _rows) if (!_idx.has(r.key)) _idx.set(r.key, r); } return _rows; }
function get(key) { rows(); return _idx.get(String(key == null ? '' : key)) || null; }
function all() { return rows().slice(); }

// ============================================================================
// الدالة الواحدة
// ============================================================================
function can(u, permission, scope) {
  return explain(u, permission, scope).ok;
}

// explain: نفس القرار + سببه (عربي/إنجليزي) + كود الرفض. مصدر واحد للتنفيذ والشرح.
function explain(u, permission, scope) {
  const key = String(permission == null ? '' : permission).trim();
  const s = scope || {};
  const deny = (reason_ar, reason_en, code) => ({ ok: false, key, reason_ar, reason_en, code: code || 'DENY' });
  if (!u || !key) return deny('مفيش حساب أو مفيش صلاحية', 'No user or no permission', 'NO_SUBJECT');
  const row = get(key);
  const path = String(s.path || (row && row.default_path) || 'cap');
  try {
    // المسارين العامّين بيقطعوا على أي نوع: صف منحة (caps) أو بوابة perms.
    if (path === 'cap') return capPath(u, key, deny, row);
    if (path === 'perms') return permsPath(u, key, row, deny);
    if (!row) {
      // مفتاح IT مش معروف = مرفوض (نفس itperms.has: القسم لازم يكون في القايمة).
      if (key.startsWith('it:')) return deny('قسم IT غير معروف', 'Unknown IT section', 'UNKNOWN_IT');
      // صلاحية مالية مش في الجدول: نفس قواعد finpermit (الدور من الإعدادات/الافتراضي، بعدها التصريح).
      if (key.startsWith('fin:')) {
        const cap = key.slice(4);
        return finPath(u, { key, kind: 'fin', capability: cap, roles: finRoles(cap) }, deny);
      }
      // مفتاح مش في الجدول = منح صريح بس (نفس سلوك caps.can): المالك أو صف منحة ساري.
      return capPath(u, key, deny, row);
    }
    if (row.paths && !row.paths.includes(path)) return deny('مسار تقييم غير معروف للصلاحية دي', 'Unknown evaluation path', 'BAD_PATH');
    switch (row.kind) {
      case 'screen': return screenPath(u, row, path, s, deny);
      case 'it': return itPath(u, row, deny);
      case 'fin': return finPath(u, row, deny);
      case 'party': return partyPath(u, row, path, s, deny);
      case 'team': return teamPath(u, row, deny);
      case 'vendor': return vendorPath(u, row, deny);
      case 'comp': return roleListPath(u, row, deny);
      case 'admin': return adminPath(u, row, deny);
      case 'money': return roleListPath(u, row, deny);
      case 'cap': return path === 'perms' ? permsPath(u, key, row, deny) : capPath(u, key, deny, row);
      default: return deny('نوع صلاحية غير معروف', 'Unknown permission kind', 'BAD_KIND');
    }
  } catch (e) {
    // أي استثناء في التقييم = رفض (fail-closed)، والسبب متسجل عشان يتشخص.
    return deny('تعذر تقييم الصلاحية: ' + String((e && e.message) || e), 'Permission evaluation failed: ' + String((e && e.message) || e), 'EVAL_ERROR');
  }
}

// ---- المسارات ----
// role: قوايم meta (بوابة الكيان المركزية) — منقول من server.js:5236-5237 بالحرف
function screenPath(u, row, path, s, deny) {
  const RLm = RL();
  // raw: نفس المقارنة الحرفية اللي كانت في الراوترز (u.role من غير تطبيع ولا gateRole).
  if (path === 'raw') {
    return (row.roles || []).includes(String(u.role || '')) ? allow(row, 'دورك في القايمة (مقارنة حرفية)', 'Your role is in the list (literal)', 'RAW_ROLE')
      : deny('دورك مش في القايمة (مقارنة حرفية)', 'Your role is not in the list (literal)', 'RAW_ROLE_NO');
  }
  if (path === 'role' && row.action !== 'view') {
    if ((row.roles || []).includes(String(u.role || ''))) return allow(row, 'دورك في قايمة الفعل', 'Your role is in the action list', 'ROLE_ACTION');
    return deny('دورك مش في قايمة الفعل', 'Your role is not in the action list', 'ROLE_NOT_IN_ACTION');
  }
  if (row.action !== 'view') return deny('مسار غير معروف لهذا الفعل', 'Unknown path for this action', 'BAD_PATH');
  if (row.action === 'view') {
    const gr = RLm.gateRole(u);
    if ((row.roles || []).includes(gr)) return allow(row, 'دورك في قايمة عرض الشاشة', 'Your role is in the screen read list', 'ROLE_READ');
    if (row.reviewer_money && String(u.role || '') === 'reviewer') return allow(row, 'المراجع المستقل بيقرا الماليات', 'Independent reviewer reads finances', 'REVIEWER_MONEY_READ');
    // H12: مدير القسم بدوره الكامل + منحة صريحة (خلف إعداد perm_by_role_full — مقفول افتراضيًا)
    const _get = !s.method || String(s.method).toUpperCase() === 'GET';
    try { if (_get && RLm.gateOn() && can(u, 'screen:' + row.entity + ':view', { path: 'perms' })) return allow(row, 'منحة صريحة (إعداد الدور الكامل شغّال)', 'Explicit grant (full-role setting on)', 'GATE_ON_GRANT'); } catch (e) { }
    return deny('دورك مش في قايمة عرض الشاشة', 'Your role is not in the screen read list', 'ROLE_NOT_IN_READ');
  }
}

// perms: منح صريح ببوابة perms (المالك · الأدمن إلا كتابة الماليات · صف منحة) — منقول من perms.js can()
function permsPath(u, key, row, deny) {
  if (isOwner(u)) return allow(row, 'أنت المالك', 'You are the owner', 'OWNER');
  const act = String((String(key).split(':')[2] || 'view')).toLowerCase();
  const _isRead = act === 'view' || act === 'read' || act === 'list';
  const entity = row && row.entity ? row.entity : (String(key).split(':')[1] || '');
  const _moneyWrite = !_isRead && isMoneyEntity(entity);
  if (String(u.role || '') === 'admin' && !_moneyWrite) return allow(row, 'مدير النظام بيشوف كل الأقسام (والكتابة على الماليات بمنحة)', 'System admin sees all sections (money writes need a grant)', 'ADMIN');
  return capPath(u, 'screen:' + entity + ':' + act, deny, row);
}

// cap: صف منحة ساري (caps) — منقول من caps.js can()
function capPath(u, key, deny, row) {
  if (isOwner(u)) return allow(row, 'أنت المالك', 'You are the owner', 'OWNER');
  const sub = String(u.username || '').toLowerCase();
  if (!sub) return deny('الحساب مش معروف', 'Unknown account', 'NO_USERNAME');
  const hit = (() => {
    try {
      return !!DB().db.prepare("SELECT 1 FROM caps WHERE subject=? AND cap=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) LIMIT 1")
        .get(sub, String(key), new Date().toISOString());
    } catch (e) { return false; }   // الجدول لسه مااتعملش: مفيش منح
  })();
  if (hit) return allow(row, 'فيه منحة صريحة سارية', 'An explicit grant is active', 'GRANT');
  return deny('مفيش منحة صريحة على الصلاحية دي', 'No explicit grant for this permission', 'NO_GRANT');
}

// it: منقول من itperms.js has() بالحرف
function itPath(u, row, deny) {
  if (isOwner(u)) return allow(row, 'أنت المالك', 'You are the owner', 'OWNER');
  if (row.owner_only) return deny('القسم ده للمالك فقط ولا يُمنح', 'This section is owner-only and cannot be granted', 'OWNER_ONLY');
  const sub = String(u.username || '').toLowerCase();
  try {
    const g = DB().db.prepare('SELECT 1 AS ok FROM admin_grants WHERE username=? AND section=? AND revoked_at IS NULL AND expires_at > ?').get(sub, row.section, Date.now());
    if (g) return allow(row, 'فيه منحة سارية على القسم', 'An active section grant exists', 'IT_GRANT');
  } catch (e) { /* الجدول لسه مااتعملش — نكمّل */ }
  if (String(u.role || '') !== 'admin') return deny('قسم IT للأدمن بمنحة من المالك', 'IT sections need an admin with an owner grant', 'IT_ROLE');
  const c = capPath(u, 'it:' + row.section, deny, row);
  return c.ok ? allow(row, 'منحة صريحة على القسم', 'Explicit grant on the section', 'IT_CAP') : c;
}

// fin: منقول من finpermit.js check() بالحرف (الحساب · المراجع · الدور · التوثيق · التصريح)
function finPath(u, row, deny) {
  const ensure = () => { try { require('./finpermit').ensure(); } catch (e) { } };
  ensure();
  const nowRow = (() => {
    try {
      const cols = new Set(DB().db.prepare("SELECT name FROM pragma_table_info('users')").all().map((r) => r.name));
      const sel = 'SELECT id,username,role,active' + (cols.has('review_account') ? ',review_account' : ',0 AS review_account') + (cols.has('totp_enabled') ? ',totp_enabled' : ',0 AS totp_enabled') + ' FROM users WHERE id=?';
      return DB().db.prepare(sel).get(u.id) || null;
    } catch (e) { return null; }
  })();
  if (!nowRow || !nowRow.active) return deny('الحساب مش موجود أو مش نشط', 'Account missing or inactive', 'FIN_ACCOUNT');
  if (nowRow.review_account || /^review\./i.test(String(nowRow.username || ''))) return deny('حساب المراجعة ممنوع من الصلاحيات المالية', 'Review accounts are barred from finance permissions', 'FIN_REVIEW');
  let nr = nowRow; try { nr = require('./scope').norm(Object.assign({}, nowRow)); } catch (e) { nr = nowRow; }
  const roleOk = (row.roles || []).includes(String(nr.role || '')) || (row.roles || []).includes(String((() => { try { return require('./roles').fullRole(nr); } catch (e) { return nr.role; } })()));
  if (!roleOk) return deny('دورك مش من أدوار الصلاحية المالية دي', 'Your role is not allowed for this finance permission', 'FIN_ROLE');
  if (!nowRow.totp_enabled) return deny('التحقق بخطوتين لازم يكون مفعّل', 'Two-factor must be enabled', 'FIN_TOTP');
  const p = (() => {
    try {
      return DB().db.prepare('SELECT * FROM fin_permits WHERE LOWER(username)=? AND active=1 AND (capability=? OR capability=?) ORDER BY (capability=?) DESC LIMIT 1')
        .get(String(nowRow.username || '').toLowerCase(), row.capability, 'all', row.capability) || null;
    } catch (e) { return null; }
  })();
  if (!p) return deny('مفيش اعتماد مالك بالاسم على الصلاحية دي', 'No owner approval by name for this permission', 'FIN_NO_APPROVAL');
  return allow(row, 'دور مالي + توثيق + اعتماد مالك', 'Finance role + 2FA + owner approval', 'FIN_OK');
}

// permsFor: تركيب صلاحيات الحساب من مصفوفة الدور + ملف الحساب (منقول من partyroles.js بالحرف).
// القاعدة: افتراضي الدور، وملف الحساب بيقفل أو يفتح في حدود الدور. العضو بياخد اللي المفوَّض فعّله بس.
// الدور غير المعروف = صفر صلاحية (مش «عميل» بالافتراضي).
function partyPerms(role, raw) {
  const p = raw || {};
  const keys = ['driver_phone', 'map', 'request', 'approve_truck', 'fleet', 'quote', 'offers', 'fuel_wallet', 'approve_shipment', 'accountant', 'finance_read'];
  if (!role) return denyPermsShape(p);
  const r = String(role);
  const base = {};
  for (const k of keys) { const row = get('party:' + k); base[k] = !!(row && (row.roles || []).includes(r)); }
  if (!keys.some((k) => base[k]) && !ACCOUNT_LEVEL_KNOWN(r)) return denyPermsShape(p);
  const member = p.member === true;
  const out = {};
  for (const k of keys) out[k] = member ? (p[k] === true && base[k] === true) : (p[k] === false ? false : base[k]);
  // CLIENT-OWNER-SEES-OWN-DUES (١ يناير ٢٠٢٧): صاحب حساب العميل بيشوف مستحقاته **دايمًا** — صلاحية «الحسابات»
  //   بتحكم بيانات غيره/موظفيه، مش بياناته هو (نفس مبدأ OWN-SCOPE-MONEY).
  const _ownerClient = (r === 'client' && member !== true);
  out.accounts = r !== 'driver' && (_ownerClient ? true : p.accounts === true);
  for (const k of EXPLICIT_PARTY) out[k] = p[k] === true && base[k] === true;
  out.trusted = r === 'client' && (p.trusted === true || p.trusted === 1 || p.trusted === '1' || p.trusted === 'نعم');
  out.owner = !member && r !== 'driver' && (r === 'client' ? true : p.owner !== false);
  out.member = member; out.pending = p.pending === true; out.role = r;
  return out;
}
function ACCOUNT_LEVEL_KNOWN(r) { return Object.keys(ACCOUNT_LEVEL).some((k) => !!(ACCOUNT_LEVEL[k] && ACCOUNT_LEVEL[k][r])); }
function denyPermsShape(p) {
  const out = {};
  for (const k of ['driver_phone', 'map', 'request', 'approve_truck', 'fleet', 'quote', 'offers', 'fuel_wallet', 'approve_shipment', 'accountant', 'finance_read']) out[k] = false;
  out.accounts = false; out.trusted = false; out.owner = false;
  out.member = !!(p && p.member === true); out.pending = !!(p && p.pending === true); out.role = null;
  return out;
}

// party: مصفوفة الدور + ملف الحساب — منقول من partyroles.js permsFor()/roleHas()
function partyPath(u, row, path, s, deny) {
  const PRm = PR();
  if (path === 'matrix' || s.role) {
    const r = String(s.role || u.role || '');
    // المصفوفة نفسها صف في الجدول (roles) — من غير نداء عكسي على roleHas.
    return (row.roles || []).includes(r) ? allow(row, 'الدور في المصفوفة', 'Role is in the matrix', 'MATRIX') : deny('الدور مش في المصفوفة', 'Role is not in the matrix', 'MATRIX_NO');
  }
  let raw = {}; try { raw = (typeof u.perms === 'string' ? JSON.parse(u.perms || '{}') : (u.perms || {})) || {}; } catch (e) { raw = {}; }
  const role = (() => { try { return PRm.roleOfUser(u); } catch (e) { return null; } })();
  const p = PRm.permsFor(role, raw);
  if (p[row.perm] === true) return allow(row, 'صلاحية الدور/الحساب مفعّلة', 'Role/account permission is on', 'PARTY_ON');
  return deny('الصلاحية مقفولة على الحساب ده', 'Permission is off for this account', 'PARTY_OFF');
}

function teamPath(u, row, deny) {
  // صفوف الفريق في الجدول نفسه (roles = [الدور]) — مفيش نداء عكسي على teamroles.can.
  if (row.screen === '*report') {
    const d = (require('./teamroles').DEFS || {})[row.team_role] || {};
    return d.at ? allow(row, 'الدور له تقرير مجدول', 'Role has a scheduled report', 'TEAM_REPORT') : deny('الدور ملوش تقرير مجدول', 'Role has no scheduled report', 'TEAM_NO_REPORT');
  }
  return (row.roles || []).includes(row.team_role) ? allow(row, 'الشاشة في دور الفريق', 'Screen belongs to the team role', 'TEAM') : deny('الشاشة مش في دور الفريق', 'Screen is not in the team role', 'TEAM_NO');
}

function vendorPath(u, row, deny) {
  // نفس منطق vendorroles.allows: صف ربط دور على الحساب (account_role_links).
  // صلاحية «مين يدير الأدوار» حارس راوت (vendorroles.STAFF) — مش صلاحية مورد.
  try {
    const r = DB().db.prepare("SELECT 1 AS ok FROM account_role_links WHERE user_id=? AND role=? LIMIT 1").get(Number(u.id), row.vendor_role);
    if (r) return allow(row, 'دور مربوط على الحساب', 'Role linked to the account', 'VENDOR_LINK');
  } catch (e) { }
  return deny('الدور مش مربوط على الحساب', 'Role is not linked to the account', 'VENDOR_NO');
}

// admin: بوابة إدارية — المالك، أو دور في القايمة. (القايمة نفسها هي اللي كانت مكتوبة بالإيد في الراوتر)
function adminPath(u, row, deny) {
  if (isOwner(u)) return allow(row, 'أنت المالك', 'You are the owner', 'OWNER');
  if ((row.roles || []).includes(String(u.role || ''))) return allow(row, 'دورك في قايمة البوابة', 'Your role is in the gate list', 'ADMIN_ROLE');
  return deny('البوابة دي مش لدورك', 'This gate is not for your role', 'ADMIN_NO');
}

function roleListPath(u, row, deny) {
  const r = String(u.role || '');
  if ((row.roles || []).includes(r)) return allow(row, 'دورك في القايمة', 'Your role is in the list', 'ROLE_LIST');
  return deny('دورك مش في القايمة', 'Your role is not in the list', 'ROLE_LIST_NO');
}

function allow(row, ar, en, code) { return { ok: true, key: row && row.key, kind: row && row.kind, reason_ar: ar, reason_en: en, code: code || 'ALLOW' }; }

// ---- المالك: نقطة واحدة (backupx)، والمالك العام مش صاحب العربية ----
function isOwner(u) { try { return !!u && require('./backupx').isOwner(u); } catch (e) { return false; } }

// ---- أسئلة التوثيق: مين يقدر على إيه ----
// rolesFor(key): الأدوار اللي بتسمح بالصلاحية من غير منح صريحة (للجدول التوثيقي).
function rolesFor(key) {
  const row = get(key); if (!row) return [];
  if (row.kind === 'money') return (row.roles || []).slice();
  if (row.kind === 'party') return (row.roles || []).slice();
  if (row.kind === 'screen') return (row.roles || []).slice();
  if (row.kind === 'comp') return (row.roles || []).slice();
  if (row.kind === 'team') return (row.roles || []).slice();
  if (row.kind === 'vendor') return ['admin', 'executive', 'data'].concat([row.vendor_role]);
  if (row.kind === 'it') return row.owner_only ? [] : (row.roles || []).slice();
  if (row.kind === 'fin') return (row.roles || []).slice();
  return [];
}
// كل الأدوار اللي الجدول بيعرفها (ستاف + طرف) — للتوثيق
function roleUniverse() {
  const out = new Set();
  try { for (const r of Object.keys(META().ROLES || {})) out.add(r); } catch (e) { }
  try { for (const r of Object.keys(PR().MATRIX || {})) out.add(r); } catch (e) { }
  try { for (const r of Object.keys(require('./teamroles').DEFS || {})) out.add(r); } catch (e) { }
  return [...out];
}
function labelOf(row) { return { ar: row.label_ar || row.key, en: row.label_en || row.key }; }

module.exports = { can, explain, get, all, rows, rolesFor, roleUniverse, labelOf, isOwner, partyPerms, denyPermsShape, KINDS, ACTION_LABEL, ENTITY_EN, roleLabel, MONEY_LISTS, MONEY_ENTITIES, ACCOUNT_LEVEL, EXPLICIT_PARTY, _build: build, _reset: () => { _rows = null; _idx = null; } };
