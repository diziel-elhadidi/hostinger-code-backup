'use strict';
// المقر التفاعلي — حالة الوكلاء الحقيقية: جدولين + heartbeat بتوكن سري + قراءة عامة للشاشة.
// الحالة التي تعرضها الشاشة derived من قائمة المهام، لا مبلّغة من الوكيل.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const D = require('./db');

const STALE_MS = 30 * 60 * 1000;               // أي heartbeat أقدم من 30 دقيقة = واقف
const LAYOUT_FILE = path.join(__dirname, 'public', 'aihq-agents.json');

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_status(
    agent_key TEXT PRIMARY KEY,
    name_ar TEXT,
    name_en TEXT,
    role TEXT,
    state TEXT,
    current_task TEXT,
    last_heartbeat TEXT,
    updated_by TEXT,
    updated_at TEXT
  )`);
  try { if (!D.db.prepare('PRAGMA table_info("agent_status")').all().some((c) => c.name === 'name_en')) D.db.exec('ALTER TABLE "agent_status" ADD COLUMN "name_en" TEXT'); } catch (e) { console.error('agent_status.name_en:', e && e.message); }   // UJ-I18N-4 (2026-12-22): كل جدول فيه name_ar لازم فيه name_en
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_todos(
    agent_key TEXT,
    todo_id TEXT,
    title TEXT,
    status TEXT,
    owner TEXT,
    updated_at TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS agent_todos_key ON agent_todos(agent_key)');
  // 2026-12-06: خريطة بين مفتاح النبض (ag-xxxxxxxxxx) ومفتاح اللّايوت الثابت (ceo, sys, ...)
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_alias(
    agent_key TEXT PRIMARY KEY,
    layout_id TEXT NOT NULL,
    note TEXT,
    created_at TEXT,
    created_by TEXT
  )`);
}
ensure();

function hbToken() {   // توكن AI HQ من خزنة الأسرار (مشفّر ومتسجل الوصول) — باتش مرحلة (د)
  return require('./secrets').get('aihq_hb_token', { actor: 'system', why: 'aihq heartbeat token check' });
}

function layout() {
  try { return JSON.parse(fs.readFileSync(LAYOUT_FILE, 'utf8')); } catch { return { site: { floor: 'الدور الأرضي', place: 'غرفة المحرك' }, agents: [] }; }
}

// 2026-12-06: مطابقة نبض الوكيل (مفتاح مجزّأ) بغرفة اللّايوت: الخريطة المحفوظة، وبعدين المفتاح نفسه، وبعدين الاسم، وبعدين الدور
const normName = (s) => String(s == null ? '' : s)
  .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
  .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
  .replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647')
  .replace(/\s+/g, ' ').trim().toLowerCase();
function aliasMap() {
  try { const rows = D.db.prepare('SELECT agent_key, layout_id FROM agent_alias').all(); return Object.fromEntries(rows.map(r => [r.agent_key, r.layout_id])); } catch (e) { return {}; }
}
function layoutKeys(L) {
  const ids = new Set(), byName = new Map(), byRole = new Map();
  for (const a of ((L && L.agents) || [])) {
    if (a.id) ids.add(String(a.id));
    if (a.code) ids.add(String(a.code));
    if (a.name) byName.set(normName(a.name), a.id || a.code);
    if (a.role) byRole.set(normName(a.role), a.id || a.code);
  }
  return { ids, byName, byRole };
}
function matchKey(row, L, amap, lk) {
  const k = String(row.agent_key || '');
  if (amap[k] && lk.ids.has(String(amap[k]))) return { key: String(amap[k]), via: 'alias' };
  if (lk.ids.has(k)) return { key: k, via: 'id' };
  const n = normName(row.name_ar);
  if (n && lk.byName.has(n)) return { key: lk.byName.get(n), via: 'name' };
  const r = normName(row.role);
  if (r && lk.byRole.has(r)) return { key: lk.byRole.get(r), via: 'role' };
  return null;
}

const deriveState = (row, nowMs) => {
  const hb = row.last_heartbeat ? Date.parse(row.last_heartbeat) : 0;
  const fresh = hb && (nowMs - hb) <= STALE_MS;
  if (!fresh) return { state: 'stopped', label: 'واقف', stale: true };
  const st = row.state === 'waiting' ? 'waiting' : 'working';
  return { state: st, label: st === 'waiting' ? 'مستني' : 'عنده شغل مفتوح', stale: false };
};

function payload() {
  const nowMs = Date.now();
  const L = layout();
  const rows = D.db.prepare('SELECT * FROM agent_status').all();
  const amap = aliasMap(); const lk = layoutKeys(L);
  const byKey = {}; const via = {}; const rawMapped = new Set();   // مفتاح الغرفة -> صف النبض (الأحدث)
  for (const r of rows) {
    const m = matchKey(r, L, amap, lk);
    if (!m) continue;
    rawMapped.add(r.agent_key); via[m.key] = m.via;
    const prev = byKey[m.key];
    if (!prev || (Date.parse(r.last_heartbeat || 0) || 0) > (Date.parse(prev.last_heartbeat || 0) || 0)) byKey[m.key] = r;
  }
  const todos = D.db.prepare('SELECT * FROM agent_todos ORDER BY agent_key, todo_id').all();
  const todoBy = {};
  for (const t of todos) (todoBy[t.agent_key] = todoBy[t.agent_key] || []).push({ id: t.todo_id, title: t.title, status: t.status, owner: t.owner, updated_at: t.updated_at });
  const seen = new Set(rawMapped);
  const agents = (L.agents || []).map(a => {
    const key = a.id || a.code;
    seen.add(key);
    const r = byKey[key];
    const d = r ? deriveState(r, nowMs) : { state: 'stopped', label: 'واقف', stale: true };
    const noPulse = d.stale;   // لا نبض حديث = «لا يوجد نبض»، لا «واقف»
    return Object.assign({}, a, {
      status: noPulse ? 'idle' : d.state,
      status_label: noPulse ? 'لا يوجد نبض' : ((r && String(r.state_label || '').trim()) || d.label),
      state_source: 'derived',
      current_task: r && !d.stale ? (r.current_task || '') : (r ? '' : 'لا توجد نبضة (heartbeat)'),
      has_pulse: !!(r && !d.stale),
      pulse_label: (r && !d.stale) ? 'نبض حديث' : 'لا يوجد نبض',
      last_heartbeat: r ? r.last_heartbeat : null,
      pulse_key: r ? r.agent_key : null,
      pulse_match: r ? (via[key] || null) : null,
      todos: todoBy[key] || []
    });
  });
  let hidden_stale = 0; let unmapped = 0;
  for (const r of rows) {
    if (seen.has(r.agent_key)) continue;
    const d = deriveState(r, nowMs);
    // صفوف ليست في اللّايوت ولا نبض حديث لها = بيانات قديمة، لا وكلاء على الشاشة
    if (d.stale) { hidden_stale++; continue; }
    unmapped++;
    agents.push({
      id: r.agent_key, code: r.agent_key, name: r.name_ar || r.agent_key, room: '', icon: 'robot',
      status: d.state, status_label: (String(r.state_label || '').trim() || d.label), state_source: 'derived', role: r.role || '',
      current_task: r.current_task || '', has_pulse: true, pulse_label: 'نبض حديث', last_heartbeat: r.last_heartbeat,
      todos: todoBy[r.agent_key] || []
    });
  }
  const live = rows.filter(r => !deriveState(r, nowMs).stale);
  const counts = {
    total: agents.length,
    working: agents.filter(a => a.status === 'working').length,
    waiting: agents.filter(a => a.status === 'waiting').length,
    stopped: agents.filter(a => a.status === 'stopped').length,
    idle: agents.filter(a => a.status === 'idle').length,
    no_pulse: agents.filter(a => !a.has_pulse).length,
    unmapped_fresh: unmapped,
    tasks: todos.filter(t => !/^(completed|closed|done|منجز|مكتمل)$/i.test(String(t.status || ''))).length
  };
  const newest = rows.reduce((m, r) => Math.max(m, r.last_heartbeat ? Date.parse(r.last_heartbeat) : 0), 0);
  return {
    version: 3,
    source: 'live',
    state_source: 'derived',
    updated_at: newest ? new Date(newest).toISOString() : null,
    served_at: new Date(nowMs).toISOString(),
    site: L.site || {},
    counts,
    live_agents: live.length,
    unmapped_fresh: unmapped,
    hidden_stale,
    agents
  };
}

// ---- شاشة المقر: القرارات + الأقسام + المستشارين + نسبة المشروع (من نفس قاعدة النظام) ----
// الأقسام: عمود tasks.dept لو موجود ومليان، وإلا من وظيفة المكلّف (نفس قاعدة صفحة الأقسام)
// 2026-12-19 (قرار المستخدم): الأقسام الـ١٧ هي مصدر العدّ الوحيد — tasks.dept. الخريطة دي للعرض/الفلترة بس.
const ROLE_HUB = { 'سيلز': 'المبيعات والعملاء', 'أوبريشن': 'التشغيل', 'محاسب': 'المالية والتحصيل', 'إدارة': 'حوكمة', 'مدير تنفيذي': 'حوكمة', 'مسؤول بيانات': 'البيانات والتقارير', 'صيانة': 'الأسطول', 'تسويق': 'التسويق', 'أمن': 'الأمن والـIT', 'تقنية': 'الأمن والـIT' };
const DEPT_LIST = (require('./meta').FIXED || {}).task_depts || [];
const hqHasCol = (t, c) => { try { return D.db.prepare('PRAGMA table_info("' + t + '")').all().some(r => String(r.name) === c); } catch (e) { return false; } };
function hqExtra() {
  const TASKS_DEPT = hqHasCol('tasks', 'dept'), TASKS_PCT = hqHasCol('tasks', 'pct');
  let emps = [];
  try { emps = D.db.prepare('SELECT code,name,role,status FROM employees').all(); } catch (e) { emps = []; }
  const roleOf = {}; for (const e of emps) roleOf[String(e.code || '').trim()] = String(e.role || '');
  const deptOfEmp = () => '';   // 2026-12-19: مفيش استنتاج قسم من الدور — القسم من tasks.dept بس
  let tks = [];
  try { tks = D.db.prepare('SELECT code,title,status,assignee,created_at,done_at,updated_at,due' + (TASKS_DEPT ? ',dept' : '') + (TASKS_PCT ? ',pct' : '') + ' FROM tasks').all(); } catch (e) { console.error('hq tasks read', e && e.message); tks = []; }
  const allTasks = tks.map(t => Object.assign({}, t, { dept: (TASKS_DEPT && String(t.dept || '').trim()) ? String(t.dept).trim() : '', pct: TASKS_PCT ? (t.pct || 0) : 0 }));
  const isDone = (s) => /^(منفذ|منفذة|مكتملة)$/.test(String(s || ''));
  const by = {}; for (const t of allTasks) { const k = String(t.assignee || '').trim(); if (!k) continue; (by[k] = by[k] || []).push(t); }
  const org = emps.map((e) => {
    const list = by[String(e.code || '').trim()] || [];
    const done = list.filter((t) => isDone(t.status)).length;
    const pct = list.length ? Math.round(list.reduce((a, t) => a + (+t.pct || 0), 0) / list.length) : 0;
    const last = list.reduce((m, t) => Math.max(m, t.updated_at ? Date.parse(t.updated_at) : 0), 0);
    const dc = {}; list.forEach((t) => { const k = t.dept || ''; if (k) dc[k] = (dc[k] || 0) + 1; });
    const dept = Object.keys(dc).sort((a, b) => dc[b] - dc[a])[0] || deptOfEmp(e.code);
    return { code: e.code, name: e.name, role: e.role || '', status: e.status || '', dept, tasks: list.length, done, open: list.length - done, pct, last_at: last ? new Date(last).toISOString() : null, ai: /\(AI\)/.test(String(e.name)) };
  });
  const tbp = {}; for (const t of allTasks) { const k = String(t.assignee || '').trim(); if (!k) continue; (tbp[k] = tbp[k] || []).push({ code: t.code, title: t.title, status: t.status, due: t.due, dept: t.dept, pct: t.pct, at: t.updated_at || '' }); }
  const dc = {}; for (const d of DEPT_LIST) dc[d] = { dept: d, total: 0, done: 0 };   // الـ١٧ قسم كلهم بيظهروا حتى لو صفر
  allTasks.forEach((t) => { const k = require('./meta').taskDeptOf(t.dept); if (!k) return;   /* 2026-12-22: الاسم القديم بيتحل للقسم القانوني بدل بلوك تايه */ dc[k] = dc[k] || { dept: k, total: 0, done: 0 }; dc[k].total++; if (isDone(t.status)) dc[k].done++; });
  const deptStats = Object.keys(dc).map((k) => dc[k]).sort((a, b) => b.total - a.total || String(a.dept).localeCompare(String(b.dept), 'ar'));
  let decs = [], decisionStats = null;
  try {
    decs = D.db.prepare('SELECT id,text,decided_by,decided_at,source,dept,task_id,artifact_url,status,needs_analysis,to_ref,routing_reason FROM decisions ORDER BY id DESC LIMIT 40').all();
    decisionStats = D.db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='جديد' THEN 1 ELSE 0 END) AS open_n, SUM(CASE WHEN status='منفذ' THEN 1 ELSE 0 END) AS done_n FROM decisions").get() || null;
  } catch (e) { decs = []; decisionStats = null; }
  let project = null;
  try {
    const pt = D.db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='منفذ' THEN 1 ELSE 0 END) AS done FROM dev_plan").get() || { total: 0, done: 0 };
    const ttot = allTasks.length, tdone = allTasks.filter((t) => isDone(t.status)).length;
    const ov = D.db.prepare("SELECT COUNT(*) AS n FROM tasks t JOIN dev_plan p ON p.id = CAST(t.plan_item AS INTEGER) WHERE t.status IN ('منفذ','منفذة','مكتملة') AND p.status = 'منفذ'").get() || { n: 0 };
    const ptot = +pt.total || 0, pdone = +pt.done || 0, ovl = +ov.n || 0;
    const total = ptot + ttot - ovl, done = pdone + tdone - ovl;
    project = { plan_total: ptot, plan_done: pdone, tasks_total: ttot, tasks_done: tdone, overlap: ovl, total: total, done: done, open: total - done, pct: total ? Math.round(done * 100 / total) : 0 };
  } catch (e) { console.error('hq project read', e && e.message); project = null; }
  let advisors = [], warnings = [], opinions = [];
  try {
    const adv = D.db.prepare("SELECT code,name,role,status,notes FROM employees WHERE role = 'advisor' ORDER BY code").all();
    let ws = []; try { ws = D.db.prepare('SELECT id,advisor_code,kind,text,where_at,action,status,decision_id,created_at FROM advisor_warnings ORDER BY id DESC LIMIT 60').all(); } catch (e) { ws = []; }
    try { opinions = D.db.prepare('SELECT id,decision_id,advisor_code,opinion,warning,created_at FROM decision_opinions ORDER BY id DESC LIMIT 200').all(); } catch (e) { opinions = []; }
    advisors = adv.map((e) => { const mine = ws.filter((w) => String(w.advisor_code) === String(e.code)); return { code: e.code, name: e.name, brief: e.notes || '', status: e.status || '', warnings: mine.length, last_warning: mine[0] || null }; });
    warnings = ws;
  } catch (e) { advisors = []; warnings = []; opinions = []; }
  return { org, tasks_by_person: tbp, decisions: decs, decision_stats: decisionStats, dept_stats: deptStats, all_tasks: allTasks, advisors: advisors, warnings: warnings, opinions: opinions, project: project };
}

// غرفة تحكم المالك: الجلسات المفتوحة الآن (قراءة فقط) — مالك/أدمن/تنفيذي
function ctlSessions() {
  const safeIso = (v) => { const n = Number(v); if (!Number.isFinite(n) || n <= 0) return null; const d = new Date(n); return isNaN(d.getTime()) ? null : d.toISOString(); };
  const devLabel = (ua) => { const x = String(ua || ''); const os = /Android/i.test(x) ? 'أندرويد' : /iPhone|iPad|iOS/i.test(x) ? 'آيفون/آيباد' : /Windows/i.test(x) ? 'ويندوز' : /Mac OS|Macintosh/i.test(x) ? 'ماك' : /Linux/i.test(x) ? 'لينكس' : 'جهاز'; const br = /Edg\//.test(x) ? 'Edge' : /Chrome\//.test(x) ? 'Chrome' : /Safari\//.test(x) ? 'Safari' : /Firefox\//.test(x) ? 'Firefox' : ''; return br ? os + ' · ' + br : os; };
  const rows = D.db.prepare("SELECT s.user_id AS uid, s.did, s.ua, s.ip, s.created, s.last_seen, x.username, x.name, x.role FROM sessions s LEFT JOIN users x ON x.id = s.user_id WHERE s.expires > ? ORDER BY s.last_seen DESC LIMIT 600").all(Date.now());
  const list = rows.map((r) => ({
    user: { id: r.uid, username: r.username || ('#' + r.uid), name: r.name || r.username || ('#' + r.uid), role: r.role || '' },
    did: r.did || null, device: devLabel(r.ua), ip: r.ip || null,
    created: safeIso(r.created), last_seen: safeIso(r.last_seen),
  }));
  const byUser = new Map();
  for (const d of list) {
    const e = byUser.get(d.user.id) || { user: d.user, sessions: 0, devices: [], last_seen: null };
    e.sessions += 1;
    if (d.device && e.devices.indexOf(d.device) < 0) e.devices.push(d.device);
    if (d.last_seen && (!e.last_seen || d.last_seen > e.last_seen)) e.last_seen = d.last_seen;
    byUser.set(d.user.id, e);
  }
  const accounts = [...byUser.values()].sort((a, b) => String(b.last_seen || '').localeCompare(String(a.last_seen || '')));
  return { served_at: new Date().toISOString(), open_sessions: list.length, accounts_count: accounts.length, accounts, sessions: list.slice(0, 200) };
}

// المالك: نفس تعريف itperms (كان مستخدم في مسار aliases من غير تعريف — اتصلح هنا)
const isOwnerUser = (x) => { try { return require('./itperms').isOwner(x); } catch (e) { return false; } };

async function route({ req, res, p, method, send, readBody, bad, forbid, u }) {
  if (p[0] !== 'aihq') return false;
  if (p[1] === 'agents' && method === 'GET') {
    // القراءة: توكن الوكيل أو جلسة موظف داخلي. المسار مستثنى من بوابة النسخة التجريبية فلازم حماية هنا
    const want = hbToken(), got = String(req.headers['x-aihq-token'] || '');
    const okTok = !!(want && got && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)));
    const staff = !!(u && (isOwnerUser(u) || ['admin', 'executive'].indexOf(String(u.role)) >= 0));   // غرفة المحرك: المالك والإدارة التنفيذية بس (طلب محمد ٧ ديسمبر)
    if (!okTok && !staff) throw forbid('توكن غير صحيح');
    send(res, 200, payload()); return true;
  }
  if (p[1] === 'agents' && method === 'GET') {   // قراءة حالة الوكلاء بجلسة موظف مخوّل (كان يرجع 404/403 للواجهة)
    if (!u || !(isOwnerUser(u) || ['admin', 'executive', 'ops_mgr'].indexOf(String(u.role)) >= 0)) throw forbid('هذه الشاشة للمالك والإدارة فقط');
    send(res, 200, payload()); return true;
  }
  if (p[1] === 'agents-admin' && method === 'GET') {
    // شاشة المقر (مرحلة أولى): نفس بيانات /api/aihq/agents لكن بجلسة أدمن صريحة
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    send(res, 200, payload()); return true;
  }
  if (p[1] === 'assignment' && method === 'GET') {
    // إسناد المهام للوكلاء (٢٦١ مهمة) — الملف زي ما هو
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    let as = null;
    try { as = JSON.parse(fs.readFileSync(path.join(D.DATA_DIR, 'agent_assignment.json'), 'utf8')); } catch (e) { as = null; }
    if (!as) throw bad('ملف إسناد المهام غير موجود');
    send(res, 200, as); return true;
  }
  if (p[1] === 'standards' && method === 'GET') {
    // خريطة المعايير (٢٤ وكيل × ٩ معايير × ٩٨ بند) — الملف زي ما هو، والنسب null تفضل null («غير مقاس»)
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    let sm = null;
    try { sm = JSON.parse(fs.readFileSync(path.join(D.DATA_DIR, 'standards_map.json'), 'utf8')); } catch (e) { sm = null; }
    if (!sm) throw bad('ملف المعايير غير موجود');
    send(res, 200, sm); return true;
  }
  if (p[1] === 'hq' && method === 'GET') {
    // شاشة المقر: الوكلاء + ملف المهام + القرارات + الأقسام + المستشارين — جلسة أدمن بس
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    const pl = payload();
    let tf = null;
    try {
      const raw = fs.readFileSync(path.join(D.DATA_DIR, 'aihq-tasks.json'), 'utf8');
      tf = JSON.parse(raw);
      if (tf && Array.isArray(tf.tasks)) {
        tf.tasks = tf.tasks.map(t => Object.assign({}, t, { title: t.title_withheld ? '' : t.title }));
        delete tf.withheld_titles;
      }
    } catch (e) { tf = null; }
    // أي فشل في القسم ده مايكسرش الشاشة: بترجع البيانات الأساسية بس
    let extra = {};
    try { extra = hqExtra(); } catch (e) { console.error('hq extra failed', e && e.message); extra = {}; }
    send(res, 200, Object.assign({}, pl, { tasks: tf }, extra)); return true;
  }
  if (p[1] === 'aliases') {   // 2026-12-06: خريطة مفاتيح النبض المجزّأة بمفاتيح اللّايوت — للمالك
    if (!isOwnerUser(u)) throw forbid('خريطة مفاتيح الوكلاء للمالك بس');
    if (method === 'GET') { const am = aliasMap(); send(res, 200, { aliases: Object.entries(am).map(([agent_key, layout_id]) => ({ agent_key, layout_id })), layout: Array.from(layoutKeys(layout()).ids) }); return true; }
    const b = await readBody(req);
    const key = String((b && (b.agent_key || b.key)) || '').trim();
    if (!key) throw bad('اكتب مفتاح النبض');
    if (b && b.remove) { D.db.prepare('DELETE FROM agent_alias WHERE agent_key=?').run(key); D.bump(); send(res, 200, { ok: true, removed: key }); return true; }
    const target = String((b && (b.layout_id || b.agent || b.to)) || '').trim();
    if (!layoutKeys(layout()).ids.has(target)) throw bad('مفتاح التخطيط غير موجود');
    const nowIso = new Date().toISOString();
    D.db.prepare('INSERT INTO agent_alias(agent_key,layout_id,note,created_at,created_by) VALUES(?,?,?,?,?) ON CONFLICT(agent_key) DO UPDATE SET layout_id=excluded.layout_id, note=excluded.note, created_at=excluded.created_at, created_by=excluded.created_by').run(key, target, String((b && b.note) || '').slice(0, 200) || null, nowIso, String(u.username || ''));
    try { D.audit(u.username, 'aihq_alias', 'aihq', key, { layout_id: target }); } catch (e) { console.error('audit', e && e.message); }
    D.bump();
    send(res, 200, { ok: true, agent_key: key, layout_id: target }); return true;
  }
  if (p[1] === 'ctl-sessions' && method === 'GET') {
    // غرفة تحكم المالك: مَن داخل الآن — قراءة فقط، مالك أو إدارة تنفيذية
    if (!u || !(isOwnerUser(u) || ['admin', 'executive'].indexOf(String(u.role)) >= 0)) throw forbid('هذه الشاشة للمالك والإدارة التنفيذية فقط');
    let out = null;
    try { out = ctlSessions(); } catch (e) { console.error('ctl-sessions failed', e && e.message); throw bad('تعذر قراءة الجلسات الآن'); }
    send(res, 200, out); return true;
  }
  if (p[1] === 'cmd' && method === 'POST') {
    // سطر أوامر غرفة المالك: نية → سطر تأكيد واحد → تنفيذ (التدقيق قبل أي تغيير)
    if (!u || !(isOwnerUser(u) || ['admin', 'executive'].indexOf(String(u.role)) >= 0)) throw forbid('سطر الأوامر للمالك والإدارة التنفيذية بس');
    const b = await readBody(req);
    const text = String((b && b.text) || '').slice(0, 300);
    if (!text.trim()) throw bad('اكتب أمرك الأول');
    const cmd = require('./ctlcmd');
    const out = (b && b.confirm) ? cmd.run(u, text, true) : cmd.preview(u, text);
    send(res, 200, out); return true;
  }
  if (p[1] === 'heartbeat' && method === 'POST') {
    const want = hbToken();
    if (!want) throw forbid('لم يُولَّد التوكن بعد');
    const got = String(req.headers['x-aihq-token'] || '');
    if (!got || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw forbid('توكن غير صحيح');
    const b = await readBody(req);
    const list = Array.isArray(b && b.agents) ? b.agents : [];
    if (!list.length) throw bad('لا يوجد وكلاء في الطلب');
    const now = new Date().toISOString();
    const up = D.db.prepare("INSERT INTO agent_status(agent_key,name_ar,role,state,current_task,last_heartbeat,updated_by,updated_at,state_label) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(agent_key) DO UPDATE SET name_ar=excluded.name_ar, role=excluded.role, state=excluded.state, current_task=excluded.current_task, last_heartbeat=excluded.last_heartbeat, updated_by=excluded.updated_by, updated_at=excluded.updated_at, state_label=excluded.state_label");
    const delT = D.db.prepare('DELETE FROM agent_todos WHERE agent_key=?');
    const insT = D.db.prepare('INSERT INTO agent_todos(agent_key,todo_id,title,status,owner,updated_at) VALUES(?,?,?,?,?,?)');
    const topTodos = (b && b.todos && !Array.isArray(b.todos) && typeof b.todos === 'object') ? b.todos : null;
    let n = 0;
    const lkSet = layoutKeys(layout()).ids;   // 2026-12-06: مفاتيح اللّايوت المسموح تسجيل النبض تحتها
    D.tx(() => {
      for (const a of list) {
        const want = String(a.layout_id || a.agent_id || '').trim();
        const key = (want && lkSet.has(want)) ? want : String(a.agent_key || a.key || a.id || '').trim();
        if (!key) continue;
        const st = a.state === 'waiting' ? 'waiting' : a.state === 'stopped' ? 'stopped' : 'working';
        up.run(key, String(a.name || a.name_ar || key).replace(/ديزيل/g, 'ديزل'), a.role || '', st, String(a.current_task || '').slice(0, 300), now, String(a.updated_by || 'heartbeat'), now, (String(a.state_label || '').trim().slice(0, 60) || null));
        const tl = Array.isArray(a.todos) ? a.todos : (topTodos && Array.isArray(topTodos[key]) ? topTodos[key] : null);
        if (tl) {
          delT.run(key);
          for (const t of tl.slice(0, 200)) {
            insT.run(key, String(t.id || t.todo_id || ''), String(t.title || '').slice(0, 300), String(t.status || ''), String(t.owner || ''), now);
          }
        }
        n++;
      }
    });
    D.bump();
    send(res, 200, { ok: true, agents: n, at: now });
    return true;
  }
  return false;
}

// 2026-12-21: ensureToken كانت اتشالت من الملف وباقية في التصدير → ReferenceError عند التحميل (كل مسارات AI HQ بترجع 500)
module.exports = { route, payload, hbToken };
