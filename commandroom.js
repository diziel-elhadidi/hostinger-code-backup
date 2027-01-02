'use strict';
/* ============================================================================
 * commandroom.js — غرفة القيادة داخل ديزل · DZ-199 «لوحة الجودة والرقابة»
 *
 * بنود الشيت المغطاة (بنود الفحص صفوف ٨٤٧–٨٥٠، بأسمائها ومعاييرها كما هي):
 *   T-0841 وظيفي            — نفّذ الفحص والمخالفات والمهام من المدخلات حتى الناتج.
 *   T-0842 صلاحيات          — وصول موظفي ديزل والإدارة حسب القسم والدور والشركة، ومحاولة الوصول/التعديل غير المصرح به.
 *   T-0843 تكامل واستثناءات — انتقال الناتج إلى الحزم P01/P08/P11/P14/P17، والفشل والتكرار وسجل التدقيق.
 *   T-0844 لغات وواجهة      — عربي RTL وإنجليزي LTR من غير نصوص ناقصة.
 *
 * المبدأ الأمني (أمر محمد DEF-185 / MSG-000016، البند ١٠):
 *   ١) فحص صلاحية صريح على مستوى الخادم لكل راوت — مش إخفاء عناصر واجهة.
 *   ٢) المنع الافتراضي: مفيش عضو سارٍ = مفيش وصول، ومفيش صلاحية = مفيش وصول.
 *   ٣) عزل البيانات: شركة · قسم · موظف (المالك) · وكيل — كل صف بيحمل الأربعة، والفلترة على الخادم.
 *   ٤) requireStaff وحدها مش كافية — الدور + مستوى القسم (dept_staff) + النطاق، ثلاثتهم.
 *
 * مفيش كتابة على أي جدول موجود. جداول الغرفة كلها جديدة وبادئة cr_.
 * ========================================================================== */
const D = require('./db');

// ---- الحزم المستقبِلة لناتج الغرفة (T-0843) ----
const HANDOFF_PACKAGES = ['P01', 'P08', 'P11', 'P14', 'P17'];
const OWNER_SCREEN = 'DZ-199';

// ---- الحالات (بقيم الشيت العربي، وترجمة إنجليزيّة للواجهة) ----
const INSPECTION_STATES = ['جديد', 'قيد التنفيذ', 'مكتمل', 'فاشل'];
const FINDING_STATES = ['مفتوح', 'مصلح', 'معاد اختباره', 'معتمد', 'مغلق'];
const TASK_STATES = ['جديدة', 'قيد التنفيذ', 'منتهية', 'ملغاة'];
const SEVERITIES = ['عالي', 'متوسط', 'منخفض'];

// ---- كتالوج الواجهة (T-0844): كل نص عربي له مقابل إنجليزي، ومن غير نص ناقص ----
const LABELS = {
  title: { ar: 'غرفة القيادة', en: 'Command Room' },
  subtitle: { ar: 'لوحة الجودة والرقابة — DZ-199', en: 'Quality & Control panel — DZ-199' },
  tab_overview: { ar: 'نظرة عامة', en: 'Overview' },
  tab_inspections: { ar: 'الفحص', en: 'Inspections' },
  tab_findings: { ar: 'المخالفات', en: 'Findings' },
  tab_tasks: { ar: 'المهام', en: 'Tasks' },
  tab_sheet: { ar: 'الربط بالشيت', en: 'Sheet link' },
  tab_audit: { ar: 'سجل التدقيق', en: 'Audit log' },
  tab_depts: { ar: 'توزيع الأقسام', en: 'Department assignment' },
  dept_gaps: { ar: 'موظفين من غير قسم', en: 'Staff with no department' },
  assign: { ar: 'تعيين', en: 'Assign' },
  staff_total: { ar: 'إجمالي الموظفين', en: 'Staff total' },
  assigned: { ar: 'معيّنين على قسم', en: 'Assigned' },
  unassigned: { ar: 'من غير قسم', en: 'Unassigned' },
  sync_status: { ar: 'آخر مزامنة للشيت', en: 'Last sheet sync' },
  sync_source_note: { ar: 'من مسار التصدير، مش من السيرفر', en: 'via the export path, not the server' },
  never: { ar: 'لسه ماتزامنتش', en: 'Never synced' },
  kpi_open_findings: { ar: 'مخالفات مفتوحة', en: 'Open findings' },
  kpi_inspections: { ar: 'فحوص مكتملة', en: 'Completed inspections' },
  kpi_tasks: { ar: 'مهام مفتوحة', en: 'Open tasks' },
  kpi_handed: { ar: 'بنود اتحوّلت للحزم', en: 'Items handed to packages' },
  run_inspection: { ar: 'ابدأ فحص', en: 'Run inspection' },
  inspection_title: { ar: 'عنوان الفحص', en: 'Inspection title' },
  item_code: { ar: 'بند الشيت', en: 'Sheet item' },
  package: { ar: 'الحزمة', en: 'Package' },
  dept: { ar: 'القسم', en: 'Department' },
  company: { ar: 'الشركة', en: 'Company' },
  agent: { ar: 'الوكيل', en: 'Agent' },
  checks: { ar: 'الاختبارات', en: 'Checks' },
  result: { ar: 'النتيجة', en: 'Result' },
  passed: { ar: 'ناجح', en: 'Passed' },
  failed: { ar: 'فاشل', en: 'Failed' },
  state: { ar: 'الحالة', en: 'State' },
  severity: { ar: 'الخطورة', en: 'Severity' },
  evidence: { ar: 'الدليل', en: 'Evidence' },
  created_at: { ar: 'وقت الإنشاء', en: 'Created' },
  code: { ar: 'المعرّف', en: 'Code' },
  handoff: { ar: 'تحويل للحزمة', en: 'Hand off' },
  sync_sheet: { ar: 'مزامنة الشيت', en: 'Sync sheet' },
  sync_findings: { ar: 'مزامنة المخالفات', en: 'Sync findings' },
  sync_tasks: { ar: 'مزامنة المهام', en: 'Sync tasks' },
  probe: { ar: 'فحص الموصّل', en: 'Probe connector' },
  provider: { ar: 'المزوّد', en: 'Provider' },
  sync_log: { ar: 'سجل المزامنة', en: 'Sync log' },
  handoff_target: { ar: 'الحزمة المستقبِلة', en: 'Target package' },
  connector: { ar: 'الموصّل', en: 'Connector' },
  direction: { ar: 'الاتجاه', en: 'Direction' },
  rows: { ar: 'الصفوف', en: 'Rows' },
  empty: { ar: 'مفيش بيانات', en: 'No data' },
  by_dept: { ar: 'حسب القسم', en: 'By department' },
  by_severity: { ar: 'حسب الخطورة', en: 'By severity' },
  audit_action: { ar: 'الإجراء', en: 'Action' },
  audit_by: { ar: 'المنفّذ', en: 'By' },
  at: { ar: 'الوقت', en: 'Time' },
  detail: { ar: 'التفاصيل', en: 'Details' },
};

const st = { 'جديد': { en: 'New' }, 'قيد التنفيذ': { en: 'In progress' }, 'مكتمل': { en: 'Completed' }, 'فاشل': { en: 'Failed' },
  'مفتوح': { en: 'Open' }, 'مصلح': { en: 'Fixed' }, 'معاد اختباره': { en: 'Retested' }, 'معتمد': { en: 'Approved' }, 'مغلق': { en: 'Closed' },
  'جديدة': { en: 'New' }, 'منتهية': { en: 'Done' }, 'ملغاة': { en: 'Cancelled' },
  'عالي': { en: 'High' }, 'متوسط': { en: 'Medium' }, 'منخفض': { en: 'Low' } };
for (const k of Object.keys(st)) LABELS['state_' + k] = { ar: k, en: st[k].en };

// ---- الصلاحيات: مفتاح صريح لكل قدرة + قايمة أدوار صريحة (المنع الافتراضي) ----
const CAPS = {
  view: 'admin:commandroom:view',
  run: 'admin:commandroom:run',
  write: 'admin:commandroom:write',
  review: 'admin:commandroom:review',
  sync: 'admin:sheetsync:run',
  config: 'admin:sheetsync:config',
};
const ROLE_MATRIX = {
  view: ['admin', 'executive', 'ops_mgr', 'acc_mgr', 'sales_mgr', 'fleet_mgr', 'accountant', 'operations', 'sales', 'data', 'privacy_officer'],
  run: ['admin', 'executive', 'ops_mgr', 'acc_mgr', 'sales_mgr', 'fleet_mgr', 'operations', 'data'],
  write: ['admin', 'executive', 'ops_mgr', 'acc_mgr', 'sales_mgr', 'fleet_mgr', 'operations'],
  review: ['admin', 'executive'],
  sync: ['admin', 'executive'],
  config: ['admin'],
};
/* ---- مصدر القسم: dept_staff (الموجود في النظام) — مش جدول صلاحيات جديد ----
 * dept_staff(dept, username, level, p_add, p_edit, p_del, p_dec) هو مصدر النظام لأقسام الموظفين.
 * مفتاح القسم إنجليزي (quality) ولابله عربي (الجودة والامتثال) في جدول dept — والصفوف في الغرفة
 * بتشيل الاسم العربي زي ما هو في الشيت. الجسر هنا، والمنع الافتراضي: مفيش صف = مفيش قسم = مفيش وصول. */
let _deptCache = null;
function deptTable() {
  // مصدر الأقسام في النظام: perms.depts (نفس اللي شاشة الصلاحيات بتقرا منه) — مش قايمة مكتوبة هنا
  if (_deptCache) return _deptCache;
  let rows = [];
  try { const P = require('./perms'); if (typeof P.seedDepts === 'function') { try { P.seedDepts(); } catch (e) { /* البذر اتعمل قبل كده */ } } rows = P.depts() || []; } catch (e) { rows = []; }
  _deptCache = rows;
  return rows;
}
function deptLabels() {
  const out = {};
  for (const r of deptTable()) out[r.key] = r.label;
  return out;
}
function deptNames() { return deptTable().map((r) => r.label); }
function deptRows(u) {
  const un = str(u && u.username);
  if (!un) return [];
  try { return D.db.prepare('SELECT * FROM dept_staff WHERE lower(username)=?').all(un.toLowerCase()) || []; } catch (e) { return []; }
}
function deptsOf(u) {
  const map = deptLabels();
  const out = [];
  for (const r of deptRows(u)) {
    const label = map[r.dept] || r.dept;
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}
/* مستواك في القسم: أعلى مستوى من صفوفك — owner = مراجعة، والفلاجات بتوسّع للتنفيذ والكتابة. */
function deptPower(u) {
  const rows = deptRows(u);
  const p = { view: rows.length > 0, run: false, write: false, review: false, sync: false };
  for (const r of rows) {
    if (r.level === 'owner') { p.run = p.write = p.review = p.sync = true; }
    if (Number(r.p_add) || Number(r.p_edit) || Number(r.p_dec)) p.run = true;
    if (Number(r.p_edit)) p.write = true;
    if (Number(r.p_dec)) { p.review = true; p.sync = true; }
  }
  return p;
}

let _ready = false;
function ensure() {
  if (_ready) return true;
  D.db.exec(`
    CREATE TABLE IF NOT EXISTS cr_inspections(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      item_code TEXT,
      package TEXT NOT NULL,
      company TEXT NOT NULL,
      dept TEXT NOT NULL,
      owner_agent TEXT,
      input_json TEXT,
      status TEXT NOT NULL DEFAULT 'جديد',
      result_json TEXT,
      checks_total INTEGER DEFAULT 0,
      checks_failed INTEGER DEFAULT 0,
      findings_count INTEGER DEFAULT 0,
      tasks_count INTEGER DEFAULT 0,
      idem_key TEXT NOT NULL UNIQUE,
      created_by TEXT, created_at TEXT NOT NULL,
      started_at TEXT, finished_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cr_findings(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      inspection_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL,
      category TEXT,
      evidence TEXT,
      company TEXT NOT NULL,
      dept TEXT NOT NULL,
      owner_agent TEXT,
      status TEXT NOT NULL DEFAULT 'مفتوح',
      package TEXT,
      handed_at TEXT, handed_to TEXT,
      created_by TEXT, created_at TEXT NOT NULL,
      updated_at TEXT, closed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cr_tasks(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      finding_id INTEGER,
      title TEXT NOT NULL,
      assignee TEXT,
      company TEXT NOT NULL,
      dept TEXT NOT NULL,
      due TEXT,
      status TEXT NOT NULL DEFAULT 'جديدة',
      package TEXT,
      handed_at TEXT, handed_to TEXT,
      created_by TEXT, created_at TEXT NOT NULL,
      updated_at TEXT, done_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cr_runs(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idem_key TEXT NOT NULL UNIQUE,
      inspection_id INTEGER,
      result_hash TEXT,
      status TEXT,
      at TEXT NOT NULL,
      by_user TEXT
    );
    CREATE TABLE IF NOT EXISTS cr_audit(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL, by_user TEXT, action TEXT NOT NULL,
      entity TEXT, code TEXT, detail TEXT
    );
    CREATE INDEX IF NOT EXISTS cr_findings_scope ON cr_findings(company, dept, status);
    CREATE INDEX IF NOT EXISTS cr_tasks_scope ON cr_tasks(company, dept, status);
    CREATE INDEX IF NOT EXISTS cr_audit_at ON cr_audit(at);
  `);
  _ready = true;
  return true;
}

const now = () => new Date().toISOString();
const str = (v) => String(v == null ? '' : v).trim();
const httpErr = (status, ar, en, code) => { const e = new Error(ar); e.status = status; e.message_en = en || ar; e.code = code || null; return e; };
function auditLog(u, action, entity, code, detail) {
  try {
    D.db.prepare('INSERT INTO cr_audit(at,by_user,action,entity,code,detail) VALUES(?,?,?,?,?,?)')
      .run(now(), str(u && u.username) || 'النظام', action, entity || null, code || null, detail ? JSON.stringify(detail) : null);
  } catch (e) { console.error('cr_audit:', e && e.message); }
}

// ---- الهوية والصلاحية ----
function roleOf(u) { try { const v = require('./roles').view(u); if (!v || require('./roles').isUnknown(v)) return null; return v.role; } catch (e) { return null; } }
function isTop(u) { const r = roleOf(u); return r === 'admin' || r === 'executive'; }

/* الصلاحية = (دور في القايمة) أو (منحة صريحة من permissions) — وبعدها مستوى القسم من dept_staff.
   المنع الافتراضي: أي واحدة ناقصة = ممنوع. requireStaff لوحدها مش كافية. */
function gate(u, cap) {
  if (!u) return false;
  const key = CAPS[cap]; if (!key) return false;
  let explicit = false;
  try { explicit = !!require('./permissions').can(u, key); } catch (e) { explicit = false; }
  const r = roleOf(u);
  const roleOk = !!(r && (ROLE_MATRIX[cap] || []).includes(r));
  if (!explicit && !roleOk) return false;
  if (isTop(u)) return true;                    // الإدارة العليا: كل النطاقات
  if (cap === 'config') return false;           // الإعداد للمالك/التنفيذي بس
  return !!deptPower(u)[cap];                   // مفيش صف قسم = ممنوع
}
function requireCap(u, cap) {
  if (!gate(u, cap)) throw httpErr(403, 'مفيش صلاحية لهذا الإجراء في غرفة القيادة', 'No permission for this action in the Command Room', 'CR_FORBIDDEN');
  return true;
}
/* نطاق البيانات: الإدارة العليا كل حاجة؛ غير كده (شركة + أقسام الموظف من dept_staff). */
function scopeOf(u) {
  if (isTop(u)) return { all: true };
  const depts = deptsOf(u);
  if (!depts.length) return { all: false, none: true };
  const company = str((D.getSettings() || {}).company_name);
  return { all: false, none: false, company, depts, own: str(u && u.username), level: 'dept' };
}
function scopeSql(s, alias) {
  const a = alias ? alias + '.' : '';
  if (s.all) return { where: '1=1', args: [] };
  if (s.none) return { where: '1=0', args: [] };
  const ph = s.depts.map(() => '?').join(',');
  return { where: `${a}company=? AND ${a}dept IN (${ph})`, args: [s.company].concat(s.depts) };
}
function canSee(s, row) {
  if (!row) return false;
  if (s.all) return true;
  if (s.none) return false;
  return str(row.company) === s.company && s.depts.includes(str(row.dept));
}

// ---- الترقيم ----
function nextCode(prefix, table) {
  const y = new Date().getFullYear();
  let n = 0;
  try { n = (D.db.prepare('SELECT COUNT(*) AS c FROM ' + table).get() || {}).c || 0; } catch (e) { n = 0; }
  let code;
  do { n++; code = prefix + '-' + y + '-' + String(n).padStart(4, '0'); }
  while (D.db.prepare('SELECT 1 FROM ' + table + ' WHERE code=?').get(code));
  return code;
}

// ---- سجل الاختبارات: أنواع حقيقية بتقرا من النظام نفسه ----
const CHECK_KINDS = {
  // الكيان موجود في meta وله قارئون
  entity: (c) => {
    const def = (require('./meta').entities || {})[c.target];
    if (!def) return { ok: false, expected: 'كيان معروف في meta', actual: 'مش موجود', code: 'NO_ENTITY' };
    return { ok: true, expected: 'كيان معروف في meta', actual: (def.title || c.target) + ' · قارئون: ' + (def.read || []).length, code: 'ENTITY_OK' };
  },
  // صف موجود فعلاً في جدول، والقيمة المطلوبة مطابقة
  record: (c) => {
    const t = str(c.target), k = str(c.key), v = str(c.value);
    if (!/^[a-z_][a-z0-9_]*$/i.test(t)) return { ok: false, expected: 'اسم جدول صالح', actual: t, code: 'BAD_TABLE' };
    let row = null;
    try { row = D.db.prepare(`SELECT * FROM ${t} WHERE ${/^[a-z_][a-z0-9_]*$/i.test(k) ? k : 'id'}=?`).get(v); } catch (e) { return { ok: false, expected: 'قراءة الصف', actual: String(e && e.message || e), code: 'READ_FAILED' }; }
    if (!row) return { ok: false, expected: 'صف موجود', actual: 'مفيش صف', code: 'NO_RECORD' };
    if (c.field) {
      const fv = str(row[c.field]);
      const want = c.expect != null ? str(c.expect) : null;
      const ok = want == null ? fv !== '' : fv === want;
      return { ok, expected: (c.field + ' = ' + (want == null ? '(غير فاضي)' : want)), actual: c.field + ' = ' + (fv || '(فاضي)'), code: ok ? 'FIELD_OK' : 'FIELD_MISMATCH' };
    }
    return { ok: true, expected: 'صف موجود', actual: 'موجود (' + t + ':' + v + ')', code: 'RECORD_OK' };
  },
  // قرار الصلاحية لدور معيّن على مفتاح معيّن (فحص بوابات الغرفة نفسها)
  perm: (c) => {
    const role = str(c.role), key = str(c.target);
    let dec = null;
    try { dec = require('./permissions').explain({ username: 'check:' + role, name: 'check', role }, key); } catch (e) { dec = { ok: false, reason_ar: String(e && e.message || e) }; }
    const want = c.expect === true || str(c.expect) === 'allow';
    return { ok: !!dec.ok === want, expected: want ? 'مسموح' : 'ممنوع', actual: (dec.ok ? 'مسموح' : 'ممنوع') + ' — ' + (dec.reason_ar || ''), code: dec.ok ? 'ALLOW' : 'DENY' };
  },
  // نص الواجهة موجود بالعربي والإنجليزي (T-0844)
  label: (c) => {
    const k = str(c.target), l = LABELS[k];
    const ok = !!(l && str(l.ar) && str(l.en));
    return { ok, expected: 'نص عربي وإنجليزي', actual: l ? ('ar=' + (l.ar || '') + ' · en=' + (l.en || '')) : 'مفيش مفتاح', code: ok ? 'LABEL_OK' : 'LABEL_MISSING' };
  },
  // الموصّل يقدر يوصل للشيت (T-0843) — فشل الإعداد = فشل صريح مش نجاح صامت
  sheet: async (c) => {
    let r = null;
    try { r = await require('./sheetconnector').probe(str(c.target)); } catch (e) { r = { ok: false, code: 'CONNECTOR_ERROR', note: String(e && e.message || e) }; }
    return { ok: !!r.ok, expected: 'موصّل جاهز ويقرا التبويب', actual: (r.ok ? 'جاهز' : 'غير جاهز') + (r.code ? ' [' + r.code + ']' : '') + (r.note ? ' — ' + r.note : ''), code: r.code || (r.ok ? 'SHEET_OK' : 'SHEET_NOT_READY') };
  },
};

async function runChecks(checks) {
  const out = [];
  for (let i = 0; i < checks.length; i++) {
    const c = checks[i];
    const kind = str(c && c.kind);
    const fn = CHECK_KINDS[kind];
    const base = { n: i + 1, kind, target: str(c && c.target), expect: c && c.expect, field: c && c.field, severity: str(c && c.severity) || null };
    if (!fn) { out.push(Object.assign(base, { ok: false, expected: 'نوع اختبار معروف', actual: kind || '(فاضي)', code: 'UNKNOWN_KIND' })); continue; }
    let r;
    try { r = await fn(c); } catch (e) { r = { ok: false, expected: 'تنفيذ الاختبار', actual: String(e && e.message || e), code: 'CHECK_THREW' }; }
    out.push(Object.assign(base, r));
  }
  return out;
}

// ---- تنفيذ فحص كامل: مدخلات ← اختبارات ← مخالفات ← مهام ← ناتج ----
async function createInspection(u, body) {
  ensure();
  const b = body || {};
  const title = str(b.title);
  if (!title) throw httpErr(400, 'عنوان الفحص مطلوب', 'Inspection title is required', 'CR_TITLE_REQUIRED');
  const pkg = str(b.package || OWNER_SCREEN).toUpperCase();
  if (pkg !== OWNER_SCREEN && !HANDOFF_PACKAGES.includes(pkg)) throw httpErr(400, 'الحزمة لازم تكون ' + OWNER_SCREEN + ' أو واحدة من ' + HANDOFF_PACKAGES.join(' / '), 'Package must be ' + OWNER_SCREEN + ' or one of ' + HANDOFF_PACKAGES.join(' / '), 'CR_BAD_PACKAGE');
  const depts = deptNames();
  const dept = str(b.dept);
  if (!dept || (depts.length && !depts.includes(dept))) throw httpErr(400, 'القسم مطلوب ولازم يكون من أقسام النظام', 'Department is required and must be a system department', 'CR_BAD_DEPT');
  const sc = scopeOf(u);
  const company = str(b.company) || (sc.all ? '' : sc.company);
  if (!company) throw httpErr(400, 'الشركة مطلوبة', 'Company is required', 'CR_COMPANY_REQUIRED');
  if (!sc.all && (company !== sc.company || !(sc.depts || []).includes(dept))) throw httpErr(403, 'مش من نطاقك — الشركة أو القسم مختلف', 'Out of your scope — different company or department', 'CR_OUT_OF_SCOPE');
  const checks = Array.isArray(b.checks) ? b.checks : [];
  if (!checks.length) throw httpErr(400, 'مطلوب اختبار واحد على الأقل', 'At least one check is required', 'CR_NO_CHECKS');
  const idem = str(b.idem_key) || (str(b.item_code) + '|' + pkg + '|' + dept + '|' + company);
  const prev = D.db.prepare('SELECT * FROM cr_inspections WHERE idem_key=?').get(idem);
  if (prev) return { duplicate: true, inspection: hydrate(prev), findings: findingsOf(prev.id), tasks: tasksOf(prev.id) };   // T-0843: التكرار مايعملش صف تاني

  const code = nextCode('CR-I', 'cr_inspections');
  const at = now();
  D.db.prepare(`INSERT INTO cr_inspections(code,title,item_code,package,company,dept,owner_agent,input_json,status,idem_key,created_by,created_at,started_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, title, str(b.item_code) || null, pkg, company, dept, str(b.owner_agent) || null,
    JSON.stringify({ checks, note: str(b.note) || null }), 'قيد التنفيذ', idem, str(u && u.username) || null, at, at);
  const insp = D.db.prepare('SELECT * FROM cr_inspections WHERE code=?').get(code);
  auditLog(u, 'inspection_create', 'cr_inspections', code, { title, package: pkg, dept, company, checks: checks.length });
  const out = await execute(u, insp, checks);
  return Object.assign({ duplicate: false }, out);
}

async function execute(u, insp, checks) {
  const results = await runChecks(checks);
  const failed = results.filter((r) => !r.ok);
  const at = now();
  const findings = [];
  const tasks = [];
  D.tx(() => {
    for (const f of failed) {
      const fcode = nextCode('CR-F', 'cr_findings');
      const sev = SEVERITIES.includes(str(f.severity)) ? str(f.severity) : 'متوسط';
      D.db.prepare(`INSERT INTO cr_findings(code,inspection_id,title,severity,category,evidence,company,dept,owner_agent,status,package,created_by,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(fcode, insp.id, str(f.target || f.kind) + ' — ' + str(f.code || 'فشل'),
        sev, str(f.kind), 'المتوقع: ' + str(f.expected) + ' · الفعلي: ' + str(f.actual), insp.company, insp.dept, insp.owner_agent || null,
        'مفتوح', insp.package, str(u && u.username) || null, at, at);
      findings.push(D.db.prepare('SELECT * FROM cr_findings WHERE code=?').get(fcode));
      if (sev === 'عالي') {
        const tcode = nextCode('CR-T', 'cr_tasks');
        D.db.prepare(`INSERT INTO cr_tasks(code,finding_id,title,assignee,company,dept,due,status,package,created_by,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(tcode, findings[findings.length - 1].id, 'إصلاح: ' + str(f.target || f.kind),
          null, insp.company, insp.dept, null, 'جديدة', insp.package, str(u && u.username) || null, at, at);
        tasks.push(D.db.prepare('SELECT * FROM cr_tasks WHERE code=?').get(tcode));
      }
    }
    const status = failed.length ? 'فاشل' : 'مكتمل';
    D.db.prepare('UPDATE cr_inspections SET status=?, result_json=?, checks_total=?, checks_failed=?, findings_count=?, tasks_count=?, finished_at=? WHERE id=?')
      .run(status, JSON.stringify({ checks: results }), results.length, failed.length, findings.length, tasks.length, at, insp.id);
    const hash = require('node:crypto').createHash('sha256').update(JSON.stringify(results.map((r) => [r.n, r.ok, r.code]))).digest('hex').slice(0, 16);
    try { D.db.prepare('INSERT INTO cr_runs(idem_key,inspection_id,result_hash,status,at,by_user) VALUES(?,?,?,?,?,?)').run(insp.idem_key, insp.id, hash, status, at, str(u && u.username) || null); } catch (e) { /* run مسجّل قبل كده */ }
  });
  const fresh = D.db.prepare('SELECT * FROM cr_inspections WHERE id=?').get(insp.id);
  auditLog(u, 'inspection_run', 'cr_inspections', insp.code, { status: fresh.status, checks: results.length, failed: failed.length, findings: findings.length, tasks: tasks.length });
  return { inspection: hydrate(fresh), findings: findings.map(findingOut), tasks: tasks.map(taskOut), summary: { checks: results.length, passed: results.length - failed.length, failed: failed.length, findings: findings.length, tasks: tasks.length } };
}

// ---- قراءات ----
function hydrate(row) {
  if (!row) return null;
  const o = Object.assign({}, row);
  try { o.input = row.input_json ? JSON.parse(row.input_json) : null; } catch (e) { o.input = null; }
  try { o.result = row.result_json ? JSON.parse(row.result_json) : null; } catch (e) { o.result = null; }
  delete o.input_json; delete o.result_json;
  return o;
}
function findingOut(r) { return Object.assign({}, r); }
function taskOut(r) { return Object.assign({}, r); }
function findingsOf(id) { return D.db.prepare('SELECT * FROM cr_findings WHERE inspection_id=? ORDER BY id').all(id).map(findingOut); }
function tasksOf(id) { return D.db.prepare('SELECT t.* FROM cr_tasks t JOIN cr_findings f ON f.id=t.finding_id WHERE f.inspection_id=? ORDER BY t.id').all(id).map(taskOut); }

function listInspections(u, q) {
  const s = scopeOf(u); const w = scopeSql(s, 'i');
  const args = w.args.slice();
  let extra = '';
  if (q && q.package) { extra += ' AND i.package=?'; args.push(str(q.package)); }
  if (q && q.status) { extra += ' AND i.status=?'; args.push(str(q.status)); }
  const rows = D.db.prepare('SELECT i.* FROM cr_inspections i WHERE ' + w.where + extra + ' ORDER BY i.id DESC LIMIT 200').all(...args);
  return rows.map(hydrate);
}
function getInspection(u, code) {
  const s = scopeOf(u);
  const row = D.db.prepare('SELECT * FROM cr_inspections WHERE code=?').get(str(code));
  if (!row) throw httpErr(404, 'الفحص مش موجود', 'Inspection not found', 'CR_NOT_FOUND');
  if (!canSee(s, row)) throw httpErr(403, 'الفحص بره نطاقك', 'Inspection is outside your scope', 'CR_OUT_OF_SCOPE');
  return { inspection: hydrate(row), findings: findingsOf(row.id), tasks: tasksOf(row.id) };
}
function listFindings(u, q) {
  const s = scopeOf(u); const w = scopeSql(s, 'f'); const args = w.args.slice();
  let extra = '';
  if (q && q.status) { extra += ' AND f.status=?'; args.push(str(q.status)); }
  if (q && q.package) { extra += ' AND f.package=?'; args.push(str(q.package).toUpperCase()); }
  if (q && q.severity) { extra += ' AND f.severity=?'; args.push(str(q.severity)); }
  return D.db.prepare('SELECT f.* FROM cr_findings f WHERE ' + w.where + extra + ' ORDER BY f.id DESC LIMIT 300').all(...args).map(findingOut);
}
function listTasks(u, q) {
  const s = scopeOf(u); const w = scopeSql(s, 't'); const args = w.args.slice();
  let extra = '';
  if (q && q.status) { extra += ' AND t.status=?'; args.push(str(q.status)); }
  if (q && q.package) { extra += ' AND t.package=?'; args.push(str(q.package).toUpperCase()); }
  return D.db.prepare('SELECT t.* FROM cr_tasks t WHERE ' + w.where + extra + ' ORDER BY t.id DESC LIMIT 300').all(...args).map(taskOut);
}
function setFindingState(u, code, body) {
  const s = scopeOf(u);
  const row = D.db.prepare('SELECT * FROM cr_findings WHERE code=?').get(str(code));
  if (!row) throw httpErr(404, 'المخالفة مش موجودة', 'Finding not found', 'CR_NOT_FOUND');
  if (!canSee(s, row)) throw httpErr(403, 'المخالفة بره نطاقك', 'Finding is outside your scope', 'CR_OUT_OF_SCOPE');
  const to = str((body || {}).status);
  if (!FINDING_STATES.includes(to)) throw httpErr(400, 'حالة غير معروفة', 'Unknown state', 'CR_BAD_STATE');
  // الاعتماد والإغلاق للإدارة العليا فقط (مراجعة مستقلة عن المنفّذ)
  if ((to === 'معتمد' || to === 'مغلق') && !gate(u, 'review')) throw httpErr(403, 'الاعتماد والإغلاق للمراجعة المستقلة بس', 'Approval and closing are for independent review only', 'CR_REVIEW_ONLY');
  const at = now();
  D.db.prepare('UPDATE cr_findings SET status=?, updated_at=?, closed_at=? WHERE id=?').run(to, at, to === 'مغلق' ? at : row.closed_at || null, row.id);
  auditLog(u, 'finding_state', 'cr_findings', row.code, { from: row.status, to, note: str((body || {}).note) || null });
  return findingOut(D.db.prepare('SELECT * FROM cr_findings WHERE id=?').get(row.id));
}
function setTaskState(u, code, body) {
  const s = scopeOf(u);
  const row = D.db.prepare('SELECT * FROM cr_tasks WHERE code=?').get(str(code));
  if (!row) throw httpErr(404, 'المهمة مش موجودة', 'Task not found', 'CR_NOT_FOUND');
  if (!canSee(s, row)) throw httpErr(403, 'المهمة بره نطاقك', 'Task is outside your scope', 'CR_OUT_OF_SCOPE');
  const to = str((body || {}).status);
  if (!TASK_STATES.includes(to)) throw httpErr(400, 'حالة غير معروفة', 'Unknown state', 'CR_BAD_STATE');
  const at = now();
  D.db.prepare('UPDATE cr_tasks SET status=?, updated_at=?, done_at=? WHERE id=?').run(to, at, to === 'منتهية' ? at : row.done_at || null, row.id);
  auditLog(u, 'task_state', 'cr_tasks', row.code, { from: row.status, to });
  return taskOut(D.db.prepare('SELECT * FROM cr_tasks WHERE id=?').get(row.id));
}
function overview(u) {
  const s = scopeOf(u);
  if (s.none) return { scope: 'none', kpi: { open_findings: 0, inspections: 0, open_tasks: 0, handed: 0 }, by_dept: [], by_severity: [] };
  const fw = scopeSql(s, 'f'), tw = scopeSql(s, 't'), iw = scopeSql(s, 'i');
  const one = (sql, args) => { try { return (D.db.prepare(sql).get(...args) || { c: 0 }).c || 0; } catch (e) { return 0; } };
  const kpi = {
    open_findings: one('SELECT COUNT(*) AS c FROM cr_findings f WHERE ' + fw.where + " AND f.status<>'مغلق'", fw.args),
    inspections: one('SELECT COUNT(*) AS c FROM cr_inspections i WHERE ' + iw.where + " AND i.status='مكتمل'", iw.args),
    open_tasks: one('SELECT COUNT(*) AS c FROM cr_tasks t WHERE ' + tw.where + " AND t.status IN ('جديدة','قيد التنفيذ')", tw.args),
    handed: one('SELECT COUNT(*) AS c FROM cr_findings f WHERE ' + fw.where + ' AND f.handed_at IS NOT NULL', fw.args) + one('SELECT COUNT(*) AS c FROM cr_tasks t WHERE ' + tw.where + ' AND t.handed_at IS NOT NULL', tw.args),
  };
  const by_dept = D.db.prepare('SELECT f.dept AS dept, COUNT(*) AS c FROM cr_findings f WHERE ' + fw.where + " AND f.status<>'مغلق' GROUP BY f.dept").all(...fw.args);
  const by_severity = D.db.prepare('SELECT f.severity AS severity, COUNT(*) AS c FROM cr_findings f WHERE ' + fw.where + " AND f.status<>'مغلق' GROUP BY f.severity").all(...fw.args);
  return { scope: s.all ? 'all' : 'scoped', kpi, by_dept, by_severity };
}

// ---- التحويل للحزم (T-0843) ----
function handoff(u, body) {
  const pkg = str((body || {}).package).toUpperCase();
  if (!HANDOFF_PACKAGES.includes(pkg)) throw httpErr(400, 'الحزمة لازم تكون واحدة من ' + HANDOFF_PACKAGES.join(' / '), 'Package must be one of ' + HANDOFF_PACKAGES.join(' / '), 'CR_BAD_PACKAGE');
  const s = scopeOf(u);
  const fw = scopeSql(s, 'f'), tw = scopeSql(s, 't');
  const at = now(); const by = str(u && u.username) || null;
  let findings = [], tasks = [];
  D.tx(() => {
    // ناتج اللوحة (DZ-199) بيتوزّع على الحزمة المطلوبة؛ والبند الموجّه لحزمة معيّنة مايتحوّلش لحزمة تانية
    findings = D.db.prepare('SELECT * FROM cr_findings f WHERE ' + fw.where + ' AND (f.package=? OR f.package=?) AND f.handed_at IS NULL').all(...fw.args, OWNER_SCREEN, pkg);
    tasks = D.db.prepare('SELECT * FROM cr_tasks t WHERE ' + tw.where + ' AND (t.package=? OR t.package=?) AND t.handed_at IS NULL').all(...tw.args, OWNER_SCREEN, pkg);
    for (const f of findings) D.db.prepare('UPDATE cr_findings SET handed_at=?, handed_to=? WHERE id=?').run(at, pkg, f.id);
    for (const t of tasks) D.db.prepare('UPDATE cr_tasks SET handed_at=?, handed_to=? WHERE id=?').run(at, pkg, t.id);
  });
  auditLog(u, 'handoff', 'package', pkg, { findings: findings.map((f) => f.code), tasks: tasks.map((t) => t.code) });
  return { package: pkg, at, findings: findings.map(findingOut), tasks: tasks.map(taskOut), count: findings.length + tasks.length, duplicate: findings.length + tasks.length === 0 };
}

function listAudit(u, q) {
  const s = scopeOf(u);
  if (s.none) return [];
  const lim = Math.min(Math.max(Number((q || {}).limit) || 100, 1), 500);
  if (s.all) return D.db.prepare('SELECT * FROM cr_audit ORDER BY id DESC LIMIT ?').all(lim);
  // غير الإدارة: سجل الأقسام اللي أنشأ فيها هو/قسمه بس
  return D.db.prepare('SELECT * FROM cr_audit WHERE by_user=? OR detail LIKE ? ORDER BY id DESC LIMIT ?')
    .all(str(u && u.username), '%"' + s.dept + '"%', lim);
}

function labels() { return LABELS; }

// ---- توزيع الأقسام (المنع الافتراضي لازم يبقى قابل للاستخدام) ----
const STAFF_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr', 'data', 'privacy_officer'];
function staffUsers() {
  let rows = [];
  try { rows = D.db.prepare('SELECT username,name,role,active FROM users WHERE active=1 ORDER BY username').all() || []; } catch (e) { rows = []; }
  const RL = require('./roles');
  return rows.filter((r) => { const v = RL.normalizeRole(r.role); return v.known && STAFF_ROLES.includes(v.role); })
    .map((r) => ({ username: r.username, name: r.name || r.username, role: RL.normalizeRole(r.role).role }));
}
function deptGaps() {
  const map = deptLabels();
  const assigned = new Set();
  try { for (const r of D.db.prepare('SELECT DISTINCT username FROM dept_staff').all()) assigned.add(String(r.username).toLowerCase()); } catch (e) { /* مفيش جدول = كلهم غير معيّنين */ }
  const staff = staffUsers();
  const unassigned = staff.filter((u) => !assigned.has(String(u.username).toLowerCase()));
  const by_dept = [];
  try { by_dept.push(...D.db.prepare('SELECT dept, COUNT(*) AS c FROM dept_staff GROUP BY dept').all().map((r) => ({ dept: map[r.dept] || r.dept, count: r.c }))); } catch (e) { /* ignore */ }
  return { staff_total: staff.length, assigned: staff.length - unassigned.length, unassigned: unassigned, by_dept: by_dept };
}
function deptKeyOf(v) {
  const want = str(v);
  const rows = deptTable();
  const byKey = rows.find((r) => r.key === want);
  if (byKey) return byKey.key;
  const byLabel = rows.find((r) => str(r.label) === want);
  return byLabel ? byLabel.key : want;
}
function assignDept(u, body, bad) {
  const b = body || {};
  const DD = require('./devdocs');
  const r = DD.setStaff(u, { dept: deptKeyOf(b.dept_key || b.dept), username: str(b.username), level: str(b.level) === 'owner' ? 'owner' : 'sub', p_add: true, p_edit: true, p_del: false, p_dec: false }, bad);
  auditLog(u, 'dept_assign', 'dept_staff', r.username, { dept: r.dept, level: r.level });
  return r;
}
function syncStatus() {
  // السيرفر مايكتبش في الشيت (مفيش أسرار على السيرفر). الدفع الفعلي من مسار التصدير، وهو اللي بيسجّل نفسه هنا.
  let lastExport = null, lastAttempt = null;
  try { lastExport = D.db.prepare("SELECT * FROM sheet_sync_log WHERE direction='export' ORDER BY id DESC LIMIT 1").get() || null; } catch (e) { lastExport = null; }
  try { lastAttempt = D.db.prepare("SELECT * FROM sheet_sync_log WHERE direction='push' ORDER BY id DESC LIMIT 1").get() || null; } catch (e) { lastAttempt = null; }
  return {
    export: lastExport ? { at: lastExport.at, ok: !!lastExport.ok, rows: lastExport.rows_written || 0, code: lastExport.code || null, by: lastExport.by_user || null } : null,
    server_attempt: lastAttempt ? { at: lastAttempt.at, ok: !!lastAttempt.ok, code: lastAttempt.code || null } : null,
    note_ar: 'الدفع للشيت من مسار التصدير (حساب محمد) — السيرفر مايكتبش في الشيت مباشرة',
    note_en: 'Sheet push happens on the export path (Mohamed\'s account) — the server never writes to the sheet directly',
  };
}

// ---- الراوتر ----
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'commandroom') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول الأول');
  const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const seg = p.slice(1);

  if (!seg.length && method === 'GET') { requireCap(u, 'view'); return send(res, 200, { overview: overview(u), labels: LABELS }), true; }
  if (seg[0] === 'overview' && method === 'GET') { requireCap(u, 'view'); return send(res, 200, overview(u)), true; }
  if (seg[0] === 'labels' && method === 'GET') { requireCap(u, 'view'); return send(res, 200, { labels: LABELS, states: { inspection: INSPECTION_STATES, finding: FINDING_STATES, task: TASK_STATES }, severities: SEVERITIES, packages: HANDOFF_PACKAGES, depts: deptNames() }), true; }

  if (seg[0] === 'inspections' && method === 'GET' && !seg[1]) { requireCap(u, 'view'); return send(res, 200, { rows: listInspections(u, q) }), true; }
  if (seg[0] === 'inspections' && method === 'POST' && !seg[1]) {
    requireCap(u, 'run');
    const b = (await readBody(req, 200000)) || {};
    return send(res, 200, await createInspection(u, b)), true;
  }
  if (seg[0] === 'inspections' && seg[1] && method === 'GET') { requireCap(u, 'view'); return send(res, 200, getInspection(u, seg[1])), true; }
  if (seg[0] === 'inspections' && seg[1] && seg[2] === 'run' && method === 'POST') {
    requireCap(u, 'run');
    const s = scopeOf(u);
    const row = D.db.prepare('SELECT * FROM cr_inspections WHERE code=?').get(str(seg[1]));
    if (!row) throw nf('الفحص مش موجود');
    if (!canSee(s, row)) throw forbid('الفحص بره نطاقك');
    let input = {}; try { input = JSON.parse(row.input_json || '{}'); } catch (e) { input = {}; }
    return send(res, 200, await execute(u, row, Array.isArray(input.checks) ? input.checks : [])), true;
  }

  if (seg[0] === 'findings' && method === 'GET' && !seg[1]) { requireCap(u, 'view'); return send(res, 200, { rows: listFindings(u, q) }), true; }
  if (seg[0] === 'findings' && seg[1] && seg[2] === 'state' && method === 'POST') {
    requireCap(u, 'write');
    const b = (await readBody(req, 10000)) || {};
    return send(res, 200, { finding: setFindingState(u, seg[1], b) }), true;
  }

  if (seg[0] === 'tasks' && method === 'GET' && !seg[1]) { requireCap(u, 'view'); return send(res, 200, { rows: listTasks(u, q) }), true; }
  if (seg[0] === 'tasks' && seg[1] && seg[2] === 'state' && method === 'POST') {
    requireCap(u, 'write');
    const b = (await readBody(req, 10000)) || {};
    return send(res, 200, { task: setTaskState(u, seg[1], b) }), true;
  }

  if (seg[0] === 'handoff' && method === 'POST') {
    requireCap(u, 'run');
    const b = (await readBody(req, 10000)) || {};
    return send(res, 200, handoff(u, b)), true;
  }
  if (seg[0] === 'audit' && method === 'GET') { requireCap(u, 'view'); return send(res, 200, { rows: listAudit(u, q) }), true; }

  if (seg[0] === 'scope' && method === 'GET') {
    // نطاقك الفعلي — الواجهة بتستخدمه تخفي اللي مش مسموح، والخادم بيمنع برضه (الإخفاء مش الحماية)
    const s = scopeOf(u);
    return send(res, 200, {
      all: !!s.all, none: !!s.none, company: s.company || null, depts: s.depts || [],
      caps: { view: gate(u, 'view'), run: gate(u, 'run'), write: gate(u, 'write'), review: gate(u, 'review'), sync: gate(u, 'sync'), config: gate(u, 'config') },
    }), true;
  }

  if (seg[0] === 'dept-gaps' && method === 'GET') { requireCap(u, 'config'); return send(res, 200, deptGaps()), true; }
  if (seg[0] === 'dept-assign' && method === 'POST') {
    requireCap(u, 'config');
    const b = (await readBody(req, 10000)) || {};
    return send(res, 200, { ok: true, assigned: assignDept(u, b, bad) }), true;
  }
  if (seg[0] === 'sync-status' && method === 'GET') { requireCap(u, 'view'); return send(res, 200, syncStatus()), true; }
  if (seg[0] === 'sync' && method === 'POST') {
    requireCap(u, 'sync');
    const b = (await readBody(req, 20000)) || {};
    const name = str(b.connector) || 'command_room';
    const payload = b.kind === 'findings' ? listFindings(u, b) : listTasks(u, b);
    const r = await require('./sheetconnector').push(name, payload, { by: str(u && u.username) });
    auditLog(u, 'sheet_push', 'connector', name, { ok: !!r.ok, code: r.code || null, rows: payload.length, written: r.written || 0, duplicates: r.duplicates || 0 });
    return send(res, r.ok ? 200 : 502, r), true;
  }

  throw nf('مسار غير معروف في غرفة القيادة');
}

module.exports = {
  route, ensure, LABELS, CAPS, ROLE_MATRIX, HANDOFF_PACKAGES, OWNER_SCREEN,
  INSPECTION_STATES, FINDING_STATES, TASK_STATES, SEVERITIES, CHECK_KINDS,
  gate, scopeOf, canSee, deptKeyOf, createInspection, execute, overview, handoff, listFindings, listTasks, deptGaps, assignDept, syncStatus, staffUsers,
  // للاختبارات
  _reset: () => { _ready = false; _deptCache = null; },
};
