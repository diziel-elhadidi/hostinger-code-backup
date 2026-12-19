'use strict';
// فصل الإدارات: كل قسم يتابع شغله فقط، ولا يدخل ولا يشوف شغل وبيانات الأقسام التانية.
//   4 أقسام، لكل قسم مدير وموظف:
//     المبيعات          مدير مبيعات (sales_mgr)            + سيلز (sales)
//     التشغيل           مدير تشغيل (ops_mgr)               + أوبريشن (operations)
//     الحسابات          مدير حسابات (acc_mgr)              + محاسب (accountant)
//     الموردين والأسطول  مدير الموردين والأسطول (fleet_mgr) + مسؤول بيانات الأسطول (data)
//   مدير النظام والمدير التنفيذي يشوفوا الكل.
//   مدير القسم: نفس صلاحيات موظف قسمه + يشوف شغل القسم كله + يعتمد شغل قسمه.
//   الموظف يشوف شغله بس حيث يوجد تكليف: السيلز عملاءه (موظف السيلز على العميل)، والأوبريشن شاحناته ونقلاتها (موظف الأوبريشن على الشاحنة).
//   الحسابات والأسطول مفيهمش تكليف بالاسم، فالموظف يشوف شغل قسمه، والاعتماد لمدير القسم.
//   بين الأقسام يعدّي الحد الأدنى اللازم بس: التشغيل يشوف اسم العميل والخط والبضاعة على أمر الشغل (من غير أسعار)،
//   والمبيعات تشوف حالة نقلات عملائها (من غير بيانات المورد)، والحسابات تشوف النقلات والأطراف عشان الفواتير.
const M = require('./meta'); const K = require('./compute'); const ROLES = require('./roles'); const D = require('./db');
const LEAD = M.LEAD;                                   // دور مدير القسم → دور موظف قسمه
const TOP = M.MANAGERS;                                // مدير النظام والمدير التنفيذي
const STAFF = new Set(M.ALL);
const isClient = (p) => !!p && String(p.type || '').startsWith('عميل');
// المستخدم بعد التطبيع: role = دور القسم الأساسي، lead = مدير قسم، role_full = الدور المسجّل
let _normWarned = false;
function norm(r) {
  if (!r) return r;
  r.role_full = r.role_full || r.role;
  // 2026-12-15: normalizeRole اختفت من roles.js في بناء واحد → getUser رمى استثناء → كل طلب مصادَق رجع 500 لمدة ٢٨ ثانية.
  // المصادقة مايصحّش تسقط عشان دالة مساعدة ناقصة: نطبع الدور زي ما هو، ونسجل مرة واحدة.
  let _n = null;
  try { if (typeof ROLES.normalizeRole === 'function') _n = ROLES.normalizeRole(r.role); }
  catch (e) { _n = null; }
  if (!_n) {
    if (!_normWarned) { _normWarned = true; try { console.error('[scope] ROLES.normalizeRole مش موجودة — الدور بيتطبع زي ما هو'); } catch (x) {} }
    _n = { role: r.role, lead: false };
  }
  r.role = _n.role; r.lead = _n.lead;
  return r;
}
const rolesWithLeads = (roles) => [...new Set(roles.flatMap(r => [r, ...Object.keys(LEAD).filter(k => LEAD[k] === r)]))];
const top = (u) => TOP.includes(ROLES.view(u).role);
const sys = (u) => { if (!u || u.id == null) return true; if (ROLES.isUnknown(u)) return false; return !STAFF.has(ROLES.view(u).role); };          // حساب نظام (تطبيق عميل / مورد) أو دور خارجي: لا يُقيَّد هنا
const mine = (row, u) => !!row && !!row.created_by && row.created_by === u.username;
const emp = (u) => u.employee || null;

// WP-06 (2026-12-20): نطاق المشاريع للستاف — الموظف اللي متسند على مشاريع في project_members
// بيتقفل على شغل المشاريع دي (نقلات وأوامر شغل). مفيش صفوف = زي الأول (من غير تقييد).
// ده اللي بيخلي «ربط الموظف بصلاحية على مشروع معين» قاعدة واحدة في السيرفر مش في الشاشة.
function projectScope(u, c) {
  if (!u || !u.username) return null;
  c = c || K.computeAll();
  c._projScope = c._projScope || new Map();
  const key = String(u.username);
  if (c._projScope.has(key)) return c._projScope.get(key);
  let s = null;
  try {
    const rows = D.db.prepare("SELECT project FROM project_members WHERE username=? AND COALESCE(active,'نعم')<>'لا'").all(key);
    if (rows.length) { s = new Set(rows.map((r) => String(r.project || '')).filter(Boolean)); if (!s.size) s = null; }
  } catch (e) { s = null; }
  c._projScope.set(key, s); return s;
}
const projOfOpRow = (o, c) => { const f = o && o.offer && c && c.maps && c.maps.off ? c.maps.off.get(o.offer) : null; return f ? (f.project || null) : null; };
const inProject = (u, c, code) => { const s = projectScope(u, c); return !s || (!!code && s.has(String(code))); };

// شاحنات موظف الأوبريشن (المكلَّف بها) وما يتبعها: موردين وملاك ومقطورات
function opsSet(u, c) {
  const key = 'ops:' + u.id + ':' + (u.employee || ''); c._scope = c._scope || new Map(); let s = c._scope.get(key); if (s) return s;
  s = { trucks: new Set(), parties: new Set(), trailers: new Set() };
  for (const t of c.R.trucks) if ((emp(u) && t.ops_emp === emp(u)) || mine(t, u)) { s.trucks.add(t.code); for (const k of [t.supplier, t.owner1, t.owner2]) if (k) s.parties.add(k); if (t.trailer) s.trailers.add(t.trailer); }
  for (const o of c.R.operations) if ((emp(u) && o.ops_emp === emp(u)) || mine(o, u)) { for (const k of [o.supplier, o.broker]) if (k) s.parties.add(k); }
  c._scope.set(key, s); return s;
}
const RULES = {
  parties(p, u, c) {
    if (u.role === 'fin_mgr') return true;   // 2026-12-07: المدير المالي بيشوف كل الأطراف (عملاء وموردين)
    if (u.role === 'accountant') return true;                                             // الفواتير وكشوف الحساب للعملاء والموردين
    if (u.role === 'sales') return isClient(p) && (u.lead || (!!emp(u) && p.sales_emp === emp(u)) || mine(p, u));
    if (u.role === 'data') return !isClient(p);
    if (u.role === 'operations') return !isClient(p) && (u.lead || p.type === 'بروكر' || opsSet(u, c).parties.has(p.code));
    return false;
  },
  leads(l, u) { return u.role === 'sales' && (u.lead || (!!emp(u) && l.sales_emp === emp(u)) || mine(l, u)); },
  offers(f, u, c) {
    if (!inProject(u, c, f.project)) return false;   // WP-06: أوامر شغل مشاريعه بس
    if (u.role === 'fin_mgr') return true;   // 2026-12-07: المدير المالي بيشوف الطلبات بأسعارها
    if (u.role === 'operations') return true;                                             // أوامر الشغل وطلبات عروض الموردين (من غير أسعار العميل)
    if (u.role === 'sales') return mine(f, u) || (f.client ? see('parties', c.maps.par.get(f.client), u, c) : !!f.lead && see('leads', c.maps.lead.get(f.lead), u, c));
    return false;
  },
  operations(o, u, c) {
    if (!inProject(u, c, projOfOpRow(o, c))) return false;   // WP-06: شغل مشروع مش من مشاريعه = مش شايفه
    if (u.role === 'fin_mgr') return true;   // 2026-12-07: كشوف الحساب محتاجة النقلات
    if (u.role === 'accountant') return true;
    if (u.role === 'sales') return see('parties', c.maps.par.get(o.client), u, c);
    if (u.role === 'operations') return u.lead || (!!emp(u) && o.ops_emp === emp(u)) || !o.ops_emp || mine(o, u);   // PH-07-F15: النقلات من غير موظف أوبريشن بتظهر لقائمة الأوبريشن بوسم «غير مسندة»
    return false;
  },
  trucks(t, u, c) { return u.role === 'data' || (u.role === 'operations' && (u.lead || opsSet(u, c).trucks.has(t.code))); },
  trailers(t, u, c) { return u.role === 'data' || (u.role === 'operations' && (u.lead || mine(t, u) || opsSet(u, c).trailers.has(t.code))); },
  drivers(d, u) { return u.role === 'data' || u.role === 'operations'; },   // السائق مستقل عن المورد: أي سائق معتمد متاح للتشغيل كله
  interactions(x, u, c) {
    if (u.role === 'sales') return mine(x, u) || (x.party ? see('parties', c.maps.par.get(x.party), u, c) : x.lead ? see('leads', c.maps.lead.get(x.lead), u, c) : false);
    if (u.role === 'accountant') return !x.lead && (x.topic === 'تحصيل' || mine(x, u));   // الحسابات: متابعات التحصيل فقط
    return false;
  },
  shortages(x, u, c) { return mine(x, u) || see('operations', c.maps.ops.get(x.operation), u, c); },
  // incidents-visible-all (قرار محمد 2026-12-10 عبر Main): النزاع حادث لازم يتشاف من كل دور عنده صلاحية قراءة النزاعات، مش يتخبى عن اللي اتبلّغ بيه. حقول الفلوس بتفضل مقنّنة بـfin
  incidents(x, u, c) { return mine(x, u) || ((M.entities.incidents.read || []).includes(u.role)); },
  custody(x, u) { return M.FINANCE.includes(u.role) || mine(x, u); },
  rent_bills(x, u, c) { return M.FINANCE.includes(u.role) || mine(x, u) || see('operations', c.maps.ops.get(x.operation), u, c); },   // فواتير الإيجار: الحسابات كلها، والتشغيل فواتير نقلاته
  ledger(x, u) { return M.FINANCE.includes(u.role); },
  supplier_change_requests(x, u) { return u.role === 'data'; },
  driver_moves(x, u) { return u.role === 'data'; },
};
// D38: حسابات البوابة (مورد / عميل / سواق / وكيل) مش «حساب نظام» — كل واحد يشوف اللي ملكه هو بس.
// قبل كده sys() كانت بترجّع true لأي دور خارج الستاف، فكل فحص ملكية (see/seeRow/seeCode) كان بيتعدّى.
const EXT_ROLES = ['portal', 'driver', 'agent'];
const isExt = (u) => !!u && u.id != null && EXT_ROLES.includes(u.role);
const ownParty = (u) => String((u && u.party) || '');
const opOf = (c, code) => (c && c.maps && c.maps.ops ? c.maps.ops.get(code) : (c && c.R ? (c.R.operations || []).find(o => o.code === code) : null));
const opMine = (o, p) => !!o && !!p && [o.client, o.supplier, o.broker, o.driver].includes(p);
const EXTRULES = {   // ملكية الطرف لحسابات البوابة — الافتراضي رفض
  parties(x, u) { return String(x.code) === ownParty(u); },
  leads() { return false; },
  offers(x, u) { return [x.client, x.supplier].includes(ownParty(u)); },
  operations(x, u) { return opMine(x, ownParty(u)); },
  trucks(x, u) { const p = ownParty(u); return !!p && (x.supplier === p || require('./linking').ownsTruck(x.code, p)); },   // 2026-12-15: الملكية من مصدر واحد
  trailers(x, u) { return [x.supplier, x.owner].includes(ownParty(u)); },
  drivers(x, u) { return [String(x.code), x.supplier].includes(ownParty(u)); },
  custody(x, u) { return x.party === ownParty(u); },
  rent_bills(x, u, c) { return x.party === ownParty(u) || opMine(opOf(c, x.operation), ownParty(u)); },
  ledger(x, u) { return x.party === ownParty(u); },
  shortages(x, u, c) { return opMine(opOf(c, x.operation), ownParty(u)); },
  incidents(x, u, c) { return x.party === ownParty(u) || opMine(opOf(c, x.operation), ownParty(u)); },
  interactions(x, u) { return x.party === ownParty(u); },
  supplier_change_requests(x, u) { return [x.supplier, x.party].includes(ownParty(u)); },
  driver_moves(x, u) { return x.driver === ownParty(u); },
};
// هل المستخدم يرى السجل ده؟ (فوق صلاحية قراءة الكيان نفسه)
// TEST-VIEW (قرار محمد ١١ ديسمبر ٢٠٢٦): أي مستخدم حقيقي مايشوفش صف is_test=1.
// مكانها هنا مش في computeAll لأن computeAll متكاشة بمفتاح إصدار القاعدة، ففلتر جوّاها بيتسرب بين المستخدمين.
// الترتيب مقصود: قبل أي استثناء، لأن مدير النظام ونائبه بيعدّوا من غير فحص صلاحيات.
// من غير مستخدم (وظايف ونظام) بيفضل شايف كل حاجة — الحماية لطلبات المستخدمين، والحارس الآلي بيثبت مفيش مسار بيسرّب.
function testAllowed(u) {
  if (!u || u.id == null) return true;
  if (D.isTestEnv()) return true;                     // بيئة التيست: كل حاجة زي ما هي
  const st = (D.reqCtx.getStore && D.reqCtx.getStore()) || {};
  if (st.show_test !== true) return false;            // ?show_test=1 بس
  return ROLES.view(u).role === 'admin';              // ومدير النظام لوحده
}
function see(e, row, u, c) {
  if (!row) return false;
  if (!testAllowed(u) && K.TEST_FLAG(row)) return false;
  u = ROLES.view(u); if (ROLES.isUnknown(u)) return false; if (ROLES.isReviewer(u)) return true; if (top(u)) return true;
  if (isExt(u)) { const g = EXTRULES[e]; return g ? !!g(row, u, c || K.computeAll()) : false; }   // D38: حساب بوابة → ملكية الطرف، ومفيش استثناء
  if (sys(u)) return true; const f = RULES[e]; if (!f) return true;
  return !!f(row, u, c || K.computeAll());
}
// نفس الفحص لكن بالكود (السجل الخام من قاعدة البيانات ما فيهوش الحقول المحسوبة زي عميل النقلة وموظف الأوبريشن)
const MAPK = { employees: 'emp', parties: 'par', trucks: 'trk', trailers: 'trl', drivers: 'drv', offers: 'off', operations: 'ops', leads: 'lead' };
function rowOf(e, code, c) { c = c || K.computeAll(); const m = MAPK[e] && c.maps[MAPK[e]]; return m ? m.get(code) : (c.R[e] || []).find(r => r.code === code); }
function seeRow(e, row, u) { if (!row) return false; if (!testAllowed(u) && K.TEST_FLAG(row)) return false;   // TEST-VIEW: seeRow ليها استثناءاتها الخاصة (sys/top) فالقاعدة لازم تتكرر هنا
  u = ROLES.view(u); if (ROLES.isUnknown(u)) return false; if (ROLES.isReviewer(u)) return true; if (isExt(u)) { const c0 = K.computeAll(); return see(e, rowOf(e, row.code, c0) || row, u, c0); } if (sys(u) || top(u) || !RULES[e]) return true; const c = K.computeAll(); return see(e, rowOf(e, row.code, c) || row, u, c); }
const seeCode = (e, code, u) => { const c = K.computeAll(); return see(e, rowOf(e, code, c), u, c); };

// ---------- اعتماد شغل القسم: مدير القسم يعتمد قسمه، والإدارة العليا تعتمد الكل ----------
function canApprove(u, e, row) {
  if (!u || u.id == null) return false; u = ROLES.view(u); if (ROLES.isUnknown(u)) return false; if (top(u)) return true;
  // منع الاعتماد الذاتي: اللي أنشأ السجل مايعتمدوش بنفسه (created_by بالـusername وapproval_by بالاسم — بنقارن الاتنين)
  if (row && row.created_by) { const cb = String(row.created_by); if (cb === String(u.username || '') || cb === String(u.name || '')) return false; }
  if (!u.lead) return false;
  if (u.role === 'sales') return e === 'offers' || (e === 'parties' && isClient(row));
  if (u.role === 'operations') return e === 'operations' && !(row && String(row.approval_note || '').startsWith('DUAL|'));   // عملية مدير الأوبريشن: اعتماد ثنائي من الإدارة العليا فقط
  if (u.role === 'data') return ['trucks', 'trailers', 'drivers'].includes(e) || (e === 'parties' && !!row && !isClient(row));
  return false;
}
const approves = (_u) => { const u = ROLES.view(_u); if (ROLES.isUnknown(u)) return null; return top(u) ? { all: true } : !u.lead ? null : u.role === 'sales' ? { offers: true, parties: 'clients' } : u.role === 'operations' ? { operations: true } : u.role === 'data' ? { trucks: true, trailers: true, drivers: true, parties: 'suppliers' } : null; };
// اعتمادات الفلوس (تسوية المورد، إلغاء قيد أو عهدة، اعتماد عهدة الأوبريشن، قرار العجز): مدير النظام ومدير الحسابات
// p54h35 (قرار Main): اعتماد العهدة والتسوية لمدير الحسابات ومدير النظام وللمحاسب العادي كمان
const acctApprove = (_u) => { const u = ROLES.view(_u); if (ROLES.isUnknown(u)) return false; return u.role === 'admin' || u.role === 'accountant'; };
const moneyBoss = (_u) => { const u = ROLES.view(_u); if (ROLES.isUnknown(u)) return false; return u.role === 'admin' || (u.role === 'accountant' && !!u.lead); };
// أي جانب من الأطراف يراه الدور: العملاء / الموردين والملاك
const partySides = (_u) => { const u = ROLES.view(_u); if (ROLES.isUnknown(u)) return []; return top(u) || u.role === 'accountant' || u.role === 'fin_mgr' ? ['clients', 'suppliers'] : u.role === 'sales' ? ['clients'] : ['operations', 'data'].includes(u.role) ? ['suppliers'] : []; };
// نوع الطرف المسموح للدور بإنشائه أو تعديله
function partyTypeOk(_u, type) { const u = ROLES.view(_u); if (ROLES.isUnknown(u) || isExt(u) || ROLES.isReviewer(u)) return false; if (sys(u) || top(u) || u.role === 'accountant' || u.role === 'fin_mgr') return true; const cl = String(type || '').startsWith('عميل'); return u.role === 'sales' ? cl : u.role === 'data' ? !cl : false; }
// نسخة من البيانات فيها ما يراه المستخدم فقط (للوحة التحكم)
// نسخة من البيانات فيها ما يراه المستخدم فقط (للوحة التحكم). TEST-VIEW: حتى top(u) بيتفلتر من التيست
function scopedR(u, c) {
  c = c || K.computeAll(); const out = {};
  for (const e of Object.keys(c.R)) {
    const def = M.entities[e];
    if (ROLES.isUnknown(u)) { out[e] = []; continue; }
    if (def && !def.read.includes(u.role) && !ROLES.isReviewer(u)) { out[e] = []; continue; }
    out[e] = c.R[e].filter(r => (testAllowed(u) || !K.TEST_FLAG(r)) && (top(u) ? true : see(e, r, u, c)));
  }
  return out;
}

module.exports = { norm, see, seeRow, seeCode, rowOf, canApprove, approves, moneyBoss, acctApprove, partySides, partyTypeOk, scopedR, rolesWithLeads, isClient, top, LEAD, projectScope, inProject, reviewerSee: (e, u) => require('./moneyroles').reviewerSee(e, u) };
