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
//   والمبيعات ترى حالة نقلات عملائها (من غير بيانات المورد)، والحسابات ترى النقلات والأطراف لأجل الفواتير.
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
  //   المصادقة لا يصح أن تسقط بسبب دالة مساعدة ناقصة: نطبع الدور كما هو، ونسجل مرة واحدة.
  let _n = null;
  try { if (typeof ROLES.normalizeRole === 'function') _n = ROLES.normalizeRole(r.role); }
  catch (e) { _n = null; }
  if (!_n) {
    if (!_normWarned) { _normWarned = true; try { console.error('[scope] ROLES.normalizeRole غير موجودة — يُطبع الدور كما هو'); } catch (x) {} }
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
  for (const t of c.R.trucks) if ((emp(u) && t.ops_emp === emp(u)) || !t.ops_emp || mine(t, u)) { s.trucks.add(t.code); for (const k of [t.supplier, t.owner1, t.owner2]) if (k) s.parties.add(k); if (t.trailer) s.trailers.add(t.trailer); }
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
    if (u.role === 'sales') return mine(f, u) || (!!emp(u) && String(f.sales_emp || '') === emp(u)) || (f.client ? see('parties', c.maps.par.get(f.client), u, c) : !!f.lead && see('leads', c.maps.lead.get(f.lead), u, c));   // ORDER-FLOW-2026-12-29: الطلب المسند لموظف السيلز يظهر له حتى لو موظف العميل حد تاني
    return false;
  },
  operations(o, u, c) {
    if (!inProject(u, c, projOfOpRow(o, c))) return false;   // WP-06: شغل مشروع مش من مشاريعه = مش شايفه
    if (u.role === 'fin_mgr') return true;   // 2026-12-07: كشوف الحساب محتاجة النقلات
    if (u.role === 'accountant') return true;
    if (u.role === 'sales') return see('parties', c.maps.par.get(o.client), u, c);
    // UJ-ORG-5.1 (٣٠ ديسمبر ٢٠٢٦): قاعدة واحدة للنقلات — tripVisible. كانت مكتوبة بالإيد هنا،
    // فكل شاشة بتعيد نفس الشرط بطريقة مختلفة. النطاق بقى هو اللي يحكم (شوف tripScope تحت).
    if (u.role === 'operations') return tripVisible(o, u, c);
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
  // incidents-visible-all (قرار محمد 2026-12-10 عبر Main): النزاع حادث يجب أن يُرى من كل دور عنده صلاحية قراءة النزاعات، لا أن يُخفى عن الذي أُبلغ به. حقول الفلوس تبقى مقنّنة بـfin
  incidents(x, u, c) { return mine(x, u) || ((M.entities.incidents.read || []).includes(u.role)); },
  custody(x, u) { return M.FINANCE.includes(u.role) || mine(x, u); },
  rent_bills(x, u, c) { return M.FINANCE.includes(u.role) || mine(x, u) || see('operations', c.maps.ops.get(x.operation), u, c); },   // فواتير الإيجار: الحسابات كلها، والتشغيل فواتير نقلاته
  ledger(x, u) { return M.FINANCE.includes(u.role); },
  supplier_change_requests(x, u) { return u.role === 'data'; },
  driver_moves(x, u) { return u.role === 'data'; },
};
// D38: حسابات البوابة (مورد / عميل / سائق / وكيل) ليست «حساب نظام» — كل واحد يرى ما يملكه هو فقط.
// قبل ذلك كانت sys() ترجع true لأي دور خارج الستاف، فكل فحص ملكية (see/seeRow/seeCode) كان يتعدى.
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
// مكانها هنا لا في computeAll لأن computeAll متكاشة بمفتاح إصدار القاعدة، ففلتر داخلها يتسرب بين المستخدمين.
// الترتيب مقصود: قبل أي استثناء، لأن مدير النظام ونائبه بيعدّوا من غير فحص صلاحيات.
// من غير مستخدم (وظايف ونظام) يبقى يرى كل شيء — الحماية لطلبات المستخدمين، والحارس الآلي يثبت أنه لا مسار يسرّب.
function testAllowed(u) {
  if (!u || u.id == null) return true;
  if (D.isTestEnv()) return true;                     //   بيئة التيست: كل شيء كما هو
  const st = (D.reqCtx.getStore && D.reqCtx.getStore()) || {};
  if (st.show_test !== true) return false;            // ?show_test=1 بس — ودي بوابة **الصف** مش بوابة فلتر SQL:
  //   2026-12-19: فلتر SQL بيتخطى بـD.withTest() بس (شوف db.js showTest). الراوت اللي محتاج يعرض تيست
  //   لازم withTest، مش reqCtx.show_test لوحدها.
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
// ٢٢ ديسمبر ٢٠٢٦: فحص الرؤية اللي بيفشل = مفيش رؤية. كان `catch { _see = true }` في server.js:388
// يعني صف بره نطاق المستخدم يتقري لما الفحص يقع.
function safeSee(e, row, u, c) { try { return see(e, row, u, c) === true; } catch (err) { return false; } }
const seeCode = (e, code, u) => { const c = K.computeAll(); return see(e, rowOf(e, code, c), u, c); };

// ---------- UJ-ORG-5.1 (٣٠ ديسمبر ٢٠٢٦): نطاق النقلات — قاعدة واحدة لكل الشاشات ----------
// العيب: الشرط كان مكتوب بالإيد في RULES.operations، وكل شاشة بتبني فلترها بنفسها، ومفيش
// قاعدة بتقرا حقل النطاق (employees.scope) اللي UJ-ORG-5.2 خلاه إجباري على كل موظف.
// القاعدة دلوقتي (مصدر واحد): الإدارة والتنفيذي والمالية والمراجع = كل النقلات ·
// مدير التشغيل = نقلات قسمه · الموظف حسب نطاقه:
//   «كل الأقسام» = كل النقلات · «قسم واحد» = نقلات قسمه · «مشاريع محددة» = مشاريعه (project_members) ·
//   مفيش نطاق (حساب قديم) = نقلاته هو بس + غير المسندة (النقلة من غير مسؤول بتفضل ظاهرة لحد ما تتسند).
const SCOPE_ALL = ['كل الأقسام', 'all', '*'];
const SCOPE_DEPT = ['قسم واحد', 'dept'];
const SCOPE_PROJ = ['مشاريع محددة', 'project'];
const _deptOfEmp = (c, code) => {
  if (!code) return '';
  c._empDept = c._empDept || new Map();
  const k = String(code);
  if (!c._empDept.has(k)) {
    let d = '';
    try { d = String((D.db.prepare('SELECT dept FROM employees WHERE code=?').get(k) || {}).dept || ''); } catch (e) { d = ''; }
    c._empDept.set(k, d);
  }
  return c._empDept.get(k);
};
function tripScope(u, c) {
  c = c || K.computeAll();
  const all = { mode: 'all', emp: '', dept: '', why: '' };
  if (!u || u.id == null) return Object.assign({}, all, { why: 'نظام' });
  const v = ROLES.view(u);
  if (ROLES.isUnknown(v)) return { mode: 'none', emp: '', dept: '', why: 'دور غير معروف' };
  if (ROLES.isReviewer(v) || top(v)) return Object.assign({}, all, { why: 'إدارة أو مراجع' });
  if (isExt(v) || sys(v)) return Object.assign({}, all, { why: 'حساب خارجي — الملكية تحكمه' });
  const myEmp = String(emp(v) || '');
  const myDept = _deptOfEmp(c, myEmp);
  if (['accountant', 'fin_mgr'].includes(v.role)) return Object.assign({}, all, { why: 'مالية' });
  if (v.role === 'sales') return { mode: 'client', emp: myEmp, dept: myDept, why: 'السيلز على عملائه' };
  if (v.role !== 'operations') return { mode: 'none', emp: myEmp, dept: myDept, why: 'الدور مش على النقلات' };
  if (v.lead) return { mode: 'dept', emp: myEmp, dept: myDept, why: 'مدير التشغيل' };
  let sc = '';
  try { sc = String((D.db.prepare('SELECT scope FROM employees WHERE code=?').get(myEmp) || {}).scope || '').trim(); } catch (e) { sc = ''; }
  if (SCOPE_ALL.includes(sc)) return { mode: 'all', emp: myEmp, dept: myDept, why: 'نطاقه: كل الأقسام' };
  if (SCOPE_DEPT.includes(sc)) return { mode: 'dept', emp: myEmp, dept: myDept, why: 'نطاقه: قسمه' };
  if (SCOPE_PROJ.includes(sc)) return { mode: 'project', emp: myEmp, dept: myDept, why: 'نطاقه: مشاريعه' };
  return { mode: 'own', emp: myEmp, dept: myDept, why: 'من غير نطاق — نقلاته' };
}
// هل النقلة في نطاق الموظف؟ (القاعدة الوحيدة اللي كل شاشة بتسأل عليها)
function tripVisible(o, u, c) {
  if (!o) return false;
  c = c || K.computeAll();
  const s = tripScope(u, c);
  if (s.mode === 'all') return true;
  if (s.mode === 'none') return false;
  if (s.mode === 'dept') return (!!s.dept && _deptOfEmp(c, o.ops_emp) === s.dept) || !o.ops_emp || mine(o, u);
  if (s.mode === 'project') return inProject(u, c, projOfOpRow(o, c));   // WP-06 نفسه
  // own: نقلاته + غير المسندة (PH-07-F15: النقلة من غير مسؤول بتظهر بوسم «غير مسندة»)
  return !o.ops_emp || (!!s.emp && o.ops_emp === s.emp) || mine(o, u);
}

// ---------- اعتماد شغل القسم: مدير القسم يعتمد قسمه، والإدارة العليا تعتمد الكل ----------
function canApprove(u, e, row) {
  if (!u || u.id == null) return false; u = ROLES.view(u); if (ROLES.isUnknown(u)) return false;
  // UJ-ORG-12 (٣٠ ديسمبر ٢٠٢٦): فصل مهام السواق — مايعتمدش صف بيتخصه (ولا ارتباطه). القاعدة في drvduty.
  try { if (!require('./drvduty').canApprove(u, e, row)) return false; } catch (err) { /* الموديول مش محمّل ⇒ الحكم زي ما هو */ }
  // منع الاعتماد الذاتي: الذي أنشأ السجل لا يعتمده بنفسه (created_by بالـusername وapproval_by بالاسم — نقارن الاثنين)
  // 2026-12-18 (قرار محمد: أي ثغرة مالية أو أمنية تُقفل فورًا): الفحص قبل استثناء الإدارة العليا —
  // الأدمن والتنفيذي لا يعتمدان سجلًا أنشآه. الاستثناء بقرار موثّق، لا بالكود.
  if (row && row.created_by) { const cb = String(row.created_by); if (cb === String(u.username || '') || cb === String(u.name || '')) return false; }
  if (top(u)) return true;
  if (!u.lead) return false;
  if (u.role === 'sales') return e === 'offers' || (e === 'parties' && isClient(row));
  if (u.role === 'operations') return e === 'operations' && !(row && String(row.approval_note || '').startsWith('DUAL|'));   // عملية مدير الأوبريشن: اعتماد ثنائي من الإدارة العليا فقط
  if (u.role === 'data') return ['trucks', 'trailers', 'drivers'].includes(e) || (e === 'parties' && !!row && !isClient(row));
  return false;
}
const approves = (_u) => { const u = ROLES.view(_u); if (ROLES.isUnknown(u)) return null; return top(u) ? { all: true } : !u.lead ? null : u.role === 'sales' ? { offers: true, parties: 'clients' } : u.role === 'operations' ? { operations: true } : u.role === 'data' ? { trucks: true, trailers: true, drivers: true, parties: 'suppliers' } : null; };
// اعتمادات الفلوس (تسوية المورد، إلغاء قيد أو عهدة، اعتماد عهدة الأوبريشن، قرار العجز): مدير النظام ومدير الحسابات
// p54h35 (قرار Main): اعتماد العهدة والتسوية لمدير الحسابات ومدير النظام وللمحاسب العادي أيضًا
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

// 2026-12-18 (بند ١٧٣): مفاتيح صلاحيات مستقلة — مش أي موظف.
// terms_edit: تعديل شروط النقل (waybill_terms و agreement_terms) للمالك والتنفيذي بس.
const PERMS = { terms_edit: ['admin', 'executive'] };
function hasPerm(_u, key) {
  const u = ROLES.view(_u);
  if (!u || ROLES.isUnknown(u)) return false;
  const roles = PERMS[key];
  return Array.isArray(roles) && roles.includes(u.role);
}
const termsEdit = (_u) => hasPerm(_u, 'terms_edit');

module.exports = { norm, safeSee, see, seeRow, seeCode, rowOf, tripScope, tripVisible, canApprove, approves, moneyBoss, acctApprove, partySides, partyTypeOk, scopedR, rolesWithLeads, isClient, top, LEAD, PERMS, hasPerm, termsEdit, projectScope, inProject, reviewerSee: (e, u) => require('./moneyroles').reviewerSee(e, u) };
