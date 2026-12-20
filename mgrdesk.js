'use strict';
/* ============================================================================
   mgrdesk.js — شاشة المدير وتقاريره ومتابعة فريقه وتفويضه وقت الغياب
   بنود: UJ-MGR-1 · UJ-MGR-2 · UJ-MGR-6 · UJ-MGR-8

   المدير = مدير قسم (roles.js: lead) أو الإدارة العليا.
   الفريق = الموظفين الشغالين في نفس قسم المدير (الدور بعد التطبيع)، ومش المدير نفسه.
   الأرقام كلها من نفس المصادر اللي الشاشات التانية بتقرا منها (tasks / operations / followups / audit) —
   مفيش رقم محسوب على مقاس الشاشة.

   التفويض (MGR-8): المدير بيسجل تفويض لمدة (من/إلى) لحد من فريقه، بنطاقات محددة،
   والصلاحيات المستعارة بتشتغل جوه المدة وبس، وبتتسجل في سجل التدقيق، وبتنتهي لوحدها.
   ============================================================================ */
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS mgr_delegations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  manager TEXT NOT NULL,
  manager_name TEXT,
  delegate TEXT NOT NULL,
  dept TEXT,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  scopes TEXT NOT NULL DEFAULT '',
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT
)`);
try { if (!D.db.prepare('PRAGMA table_info(mgr_delegations)').all().some((c) => c.name === 'max_amount')) D.db.exec('ALTER TABLE mgr_delegations ADD COLUMN max_amount REAL'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'mgrdesk.js:migrate-max_amount' }); } catch (e2) {} }
D.db.exec('CREATE INDEX IF NOT EXISTS mgr_del_manager ON mgr_delegations(manager, to_date)');
D.db.exec('CREATE INDEX IF NOT EXISTS mgr_del_delegate ON mgr_delegations(delegate, to_date)');

const DEPTS = { sales: 'المبيعات', operations: 'التشغيل', accountant: 'الحسابات', data: 'البيانات', admin: 'الإدارة', executive: 'الإدارة العليا' };
const SCOPES = {
  team: 'متابعة الفريق',
  reports: 'التقارير',
  tasks: 'توزيع المهام',
  approvals: 'الاعتمادات',
};
const DONE = ['منفذ', 'منفذة', 'مكتملة'];
const todayISO = () => { try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } };

function norm(u) { try { return require('./roles').view(u); } catch (e) { return { role: String((u && u.role) || ''), lead: false }; } }
function isManager(u) { const v = norm(u); return !!(v && (v.lead || v.role === 'admin' || v.role === 'executive')); }
function deptOf(u) { const v = norm(u); return v.role || null; }

// الفريق: نفس القسم. الحساب المرتبط بموظف (users.employee) أو بنفس الدور.
function teamOf(u) {
  const dept = deptOf(u);
  if (!dept) return [];
  const rows = D.db.prepare("SELECT id,username,name,role,employee,active FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant','agent')").all();
  const out = [];
  for (const r of rows) {
    if (r.username === u.username) continue;
    const v = norm(r);
    if (v.role !== dept) continue;
    const emp = r.employee ? D.db.prepare('SELECT code,name,role FROM employees WHERE code=?').get(String(r.employee)) : null;
    out.push({ username: r.username, name: r.name || (emp && emp.name) || r.username, employee: r.employee || null, employee_name: (emp && emp.name) || '', role: v.role, lead: !!v.lead });
  }
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

function tasksOf(empCode, from, to) {
  const out = { open: 0, overdue: 0, done: 0 };
  if (!empCode) return out;
  try {
    const t = todayISO();
    for (const r of D.db.prepare('SELECT status,due,updated_at,created_at FROM tasks WHERE assignee=?').all(String(empCode))) {
      const done = DONE.includes(String(r.status || ''));
      if (!done) { out.open++; if (r.due && String(r.due) < t) out.overdue++; }
      else { const at = String(r.updated_at || r.created_at || '').slice(0, 10); if ((!from || at >= from) && (!to || at <= to)) out.done++; }
    }
  } catch (e) { /* جدول المهام مش موجود */ }
  return out;
}
function opsOf(empCode, from, to) {
  const out = { active: 0, delivered: 0 };
  if (!empCode) return out;
  try {
    for (const r of D.db.prepare('SELECT operations.status,operations.delivery_date,operations.start_date FROM operations JOIN trucks t ON t.code=operations.truck WHERE t.ops_emp=?' + D.noTest('operations')).all(String(empCode))) {
      if (['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(String(r.status || ''))) out.active++;
      if (['تم التسليم', 'مقفلة مالياً'].includes(String(r.status || ''))) { const d = String(r.delivery_date || r.start_date || '').slice(0, 10); if ((!from || d >= from) && (!to || d <= to)) out.delivered++; }
    }
  } catch (e) {}
  return out;
}
function followupsOf(username) {
  try { return D.db.prepare("SELECT COUNT(*) c FROM followups WHERE owner=? AND COALESCE(status,'مفتوح')='مفتوح'").get(String(username)).c; } catch (e) { return 0; }
}
function lastActionOf(username) {
  try { const r = D.db.prepare('SELECT at,action,entity,code FROM audit WHERE user=? ORDER BY id DESC LIMIT 1').get(String(username)); return r ? { at: r.at, action: r.action, entity: r.entity || '', code: r.code || '' } : null; } catch (e) { return null; }
}

function memberRow(m, from, to) {
  const t = tasksOf(m.employee, from, to); const o = opsOf(m.employee, from, to);
  return Object.assign({}, m, {
    tasks_open: t.open, tasks_overdue: t.overdue, tasks_done: t.done,
    ops_active: o.active, ops_delivered: o.delivered,
    followups_open: followupsOf(m.username), last_action: lastActionOf(m.username),
  });
}
const totalsOf = (rows) => rows.reduce((a, x) => ({
  members: a.members + 1,
  tasks_open: a.tasks_open + x.tasks_open, tasks_overdue: a.tasks_overdue + x.tasks_overdue, tasks_done: a.tasks_done + x.tasks_done,
  ops_active: a.ops_active + x.ops_active, ops_delivered: a.ops_delivered + x.ops_delivered,
  followups_open: a.followups_open + x.followups_open,
}), { members: 0, tasks_open: 0, tasks_overdue: 0, tasks_done: 0, ops_active: 0, ops_delivered: 0, followups_open: 0 });

// ---------- MGR-1: شاشة المدير ----------
function screen(u, opts) {
  if (!isManager(u)) { const e = new Error('شاشة المدير لمدراء الأقسام والإدارة العليا'); e.status = 403; throw e; }
  const from = (opts && opts.from) || null, to = (opts && opts.to) || null;
  const team = teamOf(u).map((m) => memberRow(m, from, to));
  return {
    manager: { username: u.username, name: u.name || u.username, dept: deptOf(u), dept_label: DEPTS[deptOf(u)] || deptOf(u) },
    team, totals: totalsOf(team),
    delegations: delegationsOf(u.username),
    today: todayISO(),
    scopes: Object.entries(SCOPES).map(([k, l]) => ({ key: k, label: l })),
  };
}

// ---------- MGR-2: تقاريره ----------
function reports(u, opts) {
  if (!isManager(u)) { const e = new Error('تقارير المدير لمدراء الأقسام والإدارة العليا'); e.status = 403; throw e; }
  const to = (opts && opts.to) || todayISO();
  const from = (opts && opts.from) || (() => { const d = new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 29); return d.toISOString().slice(0, 10); })();
  const team = teamOf(u).map((m) => memberRow(m, from, to));
  const totals = totalsOf(team);
  const rows = team.map((m) => ({
    username: m.username, name: m.name, role: m.role,
    tasks_done: m.tasks_done, tasks_open: m.tasks_open, tasks_overdue: m.tasks_overdue,
    ops_delivered: m.ops_delivered, ops_active: m.ops_active, followups_open: m.followups_open,
    productivity: (() => { const total = m.tasks_done + m.tasks_open; return total ? Math.round((m.tasks_done / total) * 100) : null; })(),
  })).sort((a, b) => (b.tasks_done + b.ops_delivered) - (a.tasks_done + a.ops_delivered));
  return { manager: { username: u.username, name: u.name || u.username, dept: deptOf(u) }, from, to, rows, totals, note: 'الأرقام من المهام والنقلات والمتابعات المسجلة على نفس المصادر اللي الشاشات بتقرا منها.' };
}

// ---------- MGR-6: متابعة فريقه ----------
function followTeam(u) {
  if (!isManager(u)) { const e = new Error('متابعة الفريق لمدراء الأقسام والإدارة العليا'); e.status = 403; throw e; }
  const team = teamOf(u).map((m) => memberRow(m, null, null));
  const attention = team.filter((m) => m.tasks_overdue > 0 || (m.last_action && String(m.last_action.at || '') < todayISO().slice(0, 7)) || !m.last_action);
  return { manager: { username: u.username, dept: deptOf(u) }, team, attention, totals: totalsOf(team) };
}

// ---------- MGR-8: تفويض وقت الغياب ----------
function delegationsOf(manager) {
  const t = todayISO();
  return D.db.prepare('SELECT * FROM mgr_delegations WHERE manager=? ORDER BY id DESC LIMIT 50').all(String(manager || '')).map((r) => ({
    id: r.id, manager: r.manager, delegate: r.delegate, delegate_name: (() => { try { const x = D.db.prepare('SELECT name FROM users WHERE username=?').get(String(r.delegate || '')); return (x && x.name) || r.delegate; } catch (e) { return r.delegate; } })(), dept: r.dept || '', from_date: r.from_date, to_date: r.to_date,
    scopes: String(r.scopes || '').split(',').filter(Boolean), max_amount: r.max_amount == null ? null : +r.max_amount,
    reason: r.reason || '', created_at: r.created_at, revoked_at: r.revoked_at || null,
    active: !r.revoked_at && r.from_date <= t && t <= r.to_date,
  }));
}

function delegate({ u, delegate, from, to, scopes, reason, max_amount }) {
  if (!isManager(u)) { const e = new Error('التفويض لمدراء الأقسام والإدارة العليا'); e.status = 403; throw e; }
  const un = String(delegate || '').trim().toLowerCase();
  const member = teamOf(u).find((m) => m.username === un);
  if (!member) { const e = new Error('المفوَّض له لازم يكون من فريقك'); e.status = 400; throw e; }
  const f = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? String(from) : todayISO();
  const t2 = /^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) ? String(to) : f;
  if (t2 < f) { const e = new Error('تاريخ النهاية قبل البداية'); e.status = 400; throw e; }
  const list = (Array.isArray(scopes) ? scopes : String(scopes || '').split(',')).map((s) => String(s).trim()).filter((s) => SCOPES[s]);
  if (!list.length) { const e = new Error('اختار نطاق تفويض واحد على الأقل'); e.status = 400; throw e; }
  // قرار محمد (٢٠ ديسمبر): الاعتمادات تتفوّض بس بسقف المدير نفسه — مش أعلى منه أبدًا
  let cap = null; try { cap = require('./moneytiers').capOf(norm(u)); } catch (e) { cap = null; }   // السقف على الدور المطبَّع (acc_mgr ← accountant+lead)
  const want = Number(max_amount);
  const maxAmt = (cap == null) ? (want > 0 ? want : null) : Math.min(cap, want > 0 ? want : cap);
  if (list.includes('approvals') && cap === 0) { const e = new Error('سقف اعتمادك صفر — مفيش اعتمادات تتفوّض. الاختيار ده لمدير عنده سقف مالي.'); e.status = 400; throw e; }
  const id = Number(D.db.prepare('INSERT INTO mgr_delegations(manager,manager_name,delegate,dept,from_date,to_date,scopes,reason,created_by,created_at,max_amount) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(String(u.username), u.name || u.username, un, deptOf(u), f, t2, list.join(','), String(reason || '').slice(0, 300) || null, String(u.username), D.now(), maxAmt).lastInsertRowid);
  try { D.audit(u.username, 'mgr_delegate', 'users', un, { id, from: f, to: t2, scopes: list }); } catch (e) {}
  return { ok: true, id, delegation: delegationsOf(u.username).find((x) => x.id === id) };
}

function revoke({ u, id }) {
  if (!isManager(u)) { const e = new Error('التفويض لمدراء الأقسام والإدارة العليا'); e.status = 403; throw e; }
  const r = D.db.prepare('SELECT * FROM mgr_delegations WHERE id=? AND manager=?').get(+id, String(u.username));
  if (!r) { const e = new Error('التفويض غير موجود'); e.status = 404; throw e; }
  if (r.revoked_at) { const e = new Error('التفويض مسحوب بالفعل'); e.status = 400; throw e; }
  D.db.prepare('UPDATE mgr_delegations SET revoked_at=?, revoked_by=? WHERE id=?').run(D.now(), String(u.username), r.id);
  try { D.audit(u.username, 'mgr_delegate_revoke', 'users', r.delegate, { id: r.id }); } catch (e) {}
  return { ok: true };
}

// الصلاحيات المستعارة الشغالة دلوقتي لحساب معيّن (بتنتهي لوحدها بانتهاء التاريخ)
function activeFor(username) {
  const t = todayISO();
  const rows = D.db.prepare("SELECT * FROM mgr_delegations WHERE delegate=? AND revoked_at IS NULL AND from_date<=? AND to_date>=?").all(String(username || '').toLowerCase(), t, t);
  const scopes = new Set();
  for (const r of rows) for (const s of String(r.scopes || '').split(',').filter(Boolean)) scopes.add(s);
  return { manager: rows.length ? rows[0].manager : null, scopes: [...scopes], rows: rows.length };
}
// نطاقات الحساب الفعلية = نطاقه + اللي مستعار
function scopesOf(u) {
  const own = isManager(u) ? Object.keys(SCOPES) : [];
  const del = activeFor(u && u.username);
  return { own, delegated: del.scopes, effective: [...new Set([...own, ...del.scopes])], delegated_from: del.manager, delegations: del.rows };
}
const can = (u, scope) => scopesOf(u).effective.includes(scope);
// سقف الاعتماد الفعلي: المدير بسقفه، والمفوَّض بسقف المدير وبسقف التفويض — الأقل هو الحاكم
function canApproveAmount(u, amount) {
  const amt = Number(amount) || 0;
  const MT = (() => { try { return require('./moneytiers'); } catch (e) { return null; } })();
  if (isManager(u)) { if (!MT) return { ok: true, cap: null }; const c = MT.check(norm(u), amt); return { ok: !!c.ok, cap: c.cap == null ? null : c.cap, reason: c.ok ? null : 'فوق سقفك' }; }
  const act = activeFor(u && u.username);
  if (!act.scopes.includes('approvals')) return { ok: false, cap: 0, reason: 'مفيش تفويض اعتمادات شغال' };
  const rows = D.db.prepare("SELECT max_amount FROM mgr_delegations WHERE delegate=? AND revoked_at IS NULL AND from_date<=? AND to_date>=? AND scopes LIKE '%approvals%'").all(String(u.username || '').toLowerCase(), todayISO(), todayISO());
  const caps = rows.map((r) => (r.max_amount == null ? null : +r.max_amount)).filter((x) => x != null);
  const cap = caps.length ? Math.min(...caps) : 0;
  if (amt > cap) return { ok: false, cap, reason: 'فوق سقف التفويض (' + cap + ')' };
  return { ok: true, cap, delegated_from: act.manager };
}

// ---------- الراوت ----------
async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'manager') return false;
  if (!u) throw forbid('سجّل الدخول');
  const url = ctx.url || new URL('http://x/');
  if (p[1] === 'me' && method === 'GET') return send(ctx.res, 200, Object.assign({ manager: isManager(u), dept: deptOf(u), dept_label: DEPTS[deptOf(u)] || '' }, scopesOf(u))), true;
  if (p[1] === 'screen' && method === 'GET' && !p[2]) return send(ctx.res, 200, screen(u, { from: url.searchParams.get('from'), to: url.searchParams.get('to') })), true;
  if (p[1] === 'reports' && method === 'GET' && !p[2]) return send(ctx.res, 200, reports(u, { from: url.searchParams.get('from'), to: url.searchParams.get('to') })), true;
  if (p[1] === 'team' && method === 'GET' && !p[2]) return send(ctx.res, 200, followTeam(u)), true;
  if (p[1] === 'delegations' && method === 'GET' && !p[2]) return send(ctx.res, 200, { delegations: delegationsOf(u.username), scopes: Object.entries(SCOPES).map(([k, l]) => ({ key: k, label: l })) }), true;
  if (p[1] === 'delegations' && method === 'POST' && !p[2]) { const b = (await readBody(ctx.req, 20000)) || {}; return send(ctx.res, 200, delegate({ u, delegate: b.delegate, from: b.from_date || b.from, to: b.to_date || b.to, scopes: b.scopes, reason: b.reason })), true; }
  if (p[1] === 'delegations' && method === 'POST' && p[2] && p[3] === 'revoke') return send(ctx.res, 200, revoke({ u, id: p[2] })), true;
  throw nf('مسار المدير غير معروف');
}

module.exports = { canApproveAmount, DEPTS, SCOPES, isManager, deptOf, teamOf, screen, reports, followTeam, delegationsOf, delegate, revoke, activeFor, scopesOf, can, route };
