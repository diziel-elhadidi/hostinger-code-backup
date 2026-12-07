'use strict';
// المقر التفاعلي — حالة الوكلاء الحقيقية: جدولين + heartbeat بتوكن سري + قراءة عامة للشاشة.
// الحالة اللي الشاشة بتعرضها derived من قائمة المهام، مش مبلّغة من الوكيل.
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
    role TEXT,
    state TEXT,
    current_task TEXT,
    last_heartbeat TEXT,
    updated_by TEXT,
    updated_at TEXT
  )`);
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

function hbToken() {
  const r = D.db.prepare("SELECT v FROM settings WHERE k='aihq_hb_token'").get();
  if (!r) return null;
  try { return JSON.parse(r.v); } catch { return r.v; }
}
function ensureToken() {
  let t = hbToken();
  if (!t) {
    t = crypto.randomBytes(24).toString('hex');
    D.db.prepare("INSERT INTO settings(k,v) VALUES('aihq_hb_token',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(t));
  }
  return t;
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
    const noPulse = d.stale;   // مفيش نبض حديث = «لا يوجد نبض»، مش «واقف»
    // 2026-12-07 (طلب محمد عبر Main): الغرفة اللي ملهاش صف في agent_status تاخد حالتها وآخر نشاطها من ملف aihq-agents.json، والنبض الحقيقي بيكسب دايمًا
    const fb = (!r && (a.status || a.last || a.last_at)) ? { status: String(a.status || 'idle'), last: String(a.last || ''), last_at: a.last_at || null } : null;
    const fbLabel = fb ? (fb.status === 'working' ? 'شغال' : fb.status === 'waiting' ? 'مستني' : 'واقف') : null;
    return Object.assign({}, a, {
      status: fb ? fb.status : (noPulse ? 'idle' : d.state),
      status_label: fb ? fbLabel : (noPulse ? 'لا يوجد نبض' : ((r && String(r.state_label || '').trim()) || d.label)),
      state_source: fb ? 'file' : 'derived',
      current_task: fb ? fb.last : (r && !d.stale ? (r.current_task || '') : (r ? '' : 'مفيش heartbeat')),
      has_pulse: !!(r && !d.stale),
      pulse_label: fb ? 'من ملف الحالة' : ((r && !d.stale) ? 'نبض حديث' : 'لا يوجد نبض'),
      from_file: !!fb,
      last_at: fb ? fb.last_at : null,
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
    // صفوف مش في اللّايوت ومفيهاش نبض حديث = بيانات قديمة، مش وكلاء على الشاشة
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
    from_file: agents.filter(a => a.from_file).length,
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

/* قفل المقر: المالك (owner_accounts / DIZIEL_SUPERADMIN) + حساب الوكيل بس. أي حد تاني 403 + سطر في سجل التدقيق */
const AGENT_ACCOUNTS = ['instinct'];
function ownerSet() {
  try {
    const rows = D.db.prepare('SELECT username FROM owner_accounts').all().map((r) => String(r.username || '').toLowerCase());
    const env = String(process.env.DIZIEL_SUPERADMIN || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    return new Set(rows.concat(env, AGENT_ACCOUNTS));
  } catch (e) { console.error('owner list', e && e.message); return new Set(AGENT_ACCOUNTS); }
}
function isOwnerUser(u) { return !!(u && u.role === 'admin' && ownerSet().has(String(u.username || '').toLowerCase())); }

/* صلاحيات محدودة للمقر: حد أقصى 2 مستخدمين، المهام المفتوحة بس، وإلغاء فوري */
function ensureGrants() {
  try { D.db.exec("CREATE TABLE IF NOT EXISTS hq_grants(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, granted_by TEXT, granted_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, note TEXT)"); }
  catch (e) { console.error('hq_grants table', e && e.message); }
}
ensureGrants();
const MAX_GRANTS = 2;
function activeGrants() {
  const now = new Date().toISOString();
  try { return D.db.prepare('SELECT * FROM hq_grants WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY id').all(now); }
  catch (e) { console.error('grants read', e && e.message); return []; }
}
function grantOf(u) {
  if (!u) return null;
  const n = String(u.username || '').toLowerCase();
  const g = activeGrants().filter((x) => String(x.username || '').toLowerCase() === n)[0] || null;
  if (!g) return null;
  try { const r = D.db.prepare('SELECT active,totp_enabled FROM users WHERE LOWER(username)=?').get(n); if (!r || !r.active || !r.totp_enabled) return null; } catch (e) { return null; }
  return g;
}
function resolveGrantUser(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const low = raw.toLowerCase();
  let r = null;
  try { r = D.db.prepare("SELECT id,username,name,role,employee,totp_enabled FROM users WHERE LOWER(username)=? OR LOWER(TRIM(COALESCE(email,'')))=?").get(low, low); } catch (e) { r = null; }
  if (!r) { try { r = D.db.prepare("SELECT id,username,name,role,employee,totp_enabled FROM users WHERE UPPER(TRIM(COALESCE(employee,'')))=?").get(raw.toUpperCase()); } catch (e) { r = null; } }
  return r || null;
}
function userDept(u) {
  try {
    const code = String((u && u.employee) || '').trim();
    if (!code) return null;
    const e = D.db.prepare('SELECT role FROM employees WHERE code=?').get(code);
    const role = e ? String(e.role || '') : '';
    const M = { 'سيلز': 'sales', 'محاسب': 'acc', 'أوبريشن': 'ops', 'إدارة': 'exec' };
    return M[role] || null;
  } catch (e) { return null; }
}
function openTasksFor(u) {
  const dept = userDept(u);
  try {
    const rows = D.db.prepare("SELECT code,title,status,dept,assignee,created_at,due,pct FROM tasks WHERE status NOT IN ('منفذ','منفذة','مكتملة')").all();
    const list = rows;   /* قرار المالك: المستخدم الإضافي يشوف كل المهام المفتوحة */
    return { dept: dept, tasks: list };
  } catch (e) { console.error('open tasks read', e && e.message); return { dept: dept, tasks: [] }; }
}


/* تحديد القسم تلقائيًا من عنوان ونص القرار: أعلى عدد كلمات مفتاحية بيكسب، ولو مفيش وضوح يبقى «عام» */
const DEPT_WORDS = [
  ['it', ['موقع', 'تطبيق', 'صفحة', 'صفحه', 'سيرفر', 'كود', 'برمجة', 'شاشة', 'داشبورد', 'نظام', 'لينك', 'رابط', 'قاعدة بيانات', 'api', 'app', 'overlay', 'واجهة']],
  ['ops', ['تشغيل', 'رحلة', 'شحنة', 'سائق', 'عربية', 'أسطول', 'مخزن', 'توصيل', 'مينا', 'جمرك', 'بوليصة']],
  ['sales', ['عميل', 'مبيعات', 'عرض سعر', 'تسعير', 'بيع', 'اتفاقية', 'عقد', 'طلب']],
  ['mkt', ['تسويق', 'إعلان', 'اعلان', 'فيسبوك', 'انستجرام', 'محتوى', 'حملة', 'سوشيال', 'براند', 'فيديو']],
  ['acc', ['حسابات', 'فاتورة', 'ضريبة', 'راتب', 'مصروف', 'تحصيل', 'ميزانية', 'دفتر', 'قيد']],
  ['sec', ['أمن', 'امن', 'تدقيق', 'صلاحيات', 'ثغرة', 'اختراق', 'خصوصية', 'تحقق', '2fa']],
  ['maint', ['صيانة', 'ورشة', 'إصلاح', 'اصلاح', 'قطع غيار', 'زيوت', 'إطارات', 'اطارات']],
  ['exec', ['توظيف', 'هيكل', 'استراتيجية', 'مجلس', 'شراكة', 'مرتب']]
];
function classifyDept(txt) {
  const t = String(txt || '').toLowerCase();
  let best = '', score = 0;
  for (const pair of DEPT_WORDS) { const d = pair[0]; let n = 0; for (const w of pair[1]) { if (t.indexOf(String(w).toLowerCase()) >= 0) n++; } if (n > score) { score = n; best = d; } }
  return score ? best : 'عام';
}


/* مسار تحليل القرارات: القرار الجديد بيتحفظ needs_analysis=1 لحد ما المستشارين يكتبوا تحليلهم */
(function ensureDecisionAnalysis() {
  for (const c of ['needs_analysis INTEGER DEFAULT 1', 'analysis TEXT', 'to_ref TEXT', 'routing_reason TEXT', 'analyzed_at TEXT']) { try { D.db.exec('ALTER TABLE decisions ADD COLUMN ' + c); } catch (e) { /* موجود */ } }
  for (const c of ['recommendation TEXT']) { try { D.db.exec('ALTER TABLE decision_opinions ADD COLUMN ' + c); } catch (e) { /* موجود */ } }
})();

async function route({ req, res, p, method, send, readBody, bad, forbid, u }) {
  if (p[0] !== 'aihq') return false;   // إصلاح 2026-12-06: الخروج قبل بوابة المالك، وإلا كل طلب API لحساب غير مالك بيترفض
  {
    const tokRoute = (p[1] === 'agents' && method === 'GET') || (p[1] === 'heartbeat' && method === 'POST');
    if (!tokRoute) {
      const own = isOwnerUser(u);
      const g = own ? null : grantOf(u);
      const allowGrant = !!(g && p[1] === 'hq' && method === 'GET');
      if (!own && !allowGrant) {
        try {
          const ip = String((req.headers['x-forwarded-for'] || '') + '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || '';
          D.audit(u ? u.username : 'anon', 'aihq_forbidden', 'aihq', String(p.slice(1).join('/')), { method: method, role: u ? u.role : null, ip: ip, ua: String(req.headers['user-agent'] || '').slice(0, 120) });
        } catch (e) { console.error('aihq audit failed', e && e.message); }
        throw forbid('شاشة المقر للمالك بس');
      }
    }
  }

  if (p[1] === 'decisions' && p[2] && p[3] === 'opinions') {
    if (!u || u.role !== 'admin') throw forbid('تحليل القرارات للأدمن أو المستشار المسجّل بس');
    const id = parseInt(p[2], 10);
    if (!id) throw bad('رقم القرار غلط');
    const b = req._b0 || await readBody(req);
    const analysis = String((b && b.analysis) || '').trim();
    const toRef = String((b && b.to_ref) || '').trim();
    const reason = String((b && b.routing_reason) || '').trim();
    const advs = Array.isArray(b && b.advisors) ? b.advisors : [];
    if (!analysis && !advs.length) throw bad('مفيش تحليل ولا آراء — اكتب التحليل الأول');
    const nowIso = new Date().toISOString();
    const exists = D.db.prepare('SELECT id,title,text FROM decisions WHERE id=?').get(id);
    if (!exists) throw bad('القرار مش موجود');
    const insO = D.db.prepare('INSERT INTO decision_opinions(decision_id,advisor_code,opinion,warning,recommendation,created_at) VALUES(?,?,?,?,?,?)');
    let wrote = 0;
    for (const a of advs) {
      const code = String((a && a.code) || '').trim(); if (!code) continue;
      const op = String((a && a.opinion) || '').trim(), wn = String((a && a.warning) || '').trim(), rc = String((a && a.recommendation) || '').trim();
      if (!op && !wn && !rc) continue;
      insO.run(id, code, op, wn, rc, nowIso); wrote++;
    }
    D.db.prepare('UPDATE decisions SET needs_analysis=0, analysis=?, to_ref=?, routing_reason=?, analyzed_at=? WHERE id=?').run(analysis, toRef, reason, nowIso, id);
    let notif = null;
    if (toRef || reason) {
      notif = 'القرار «' + String(exists.title || exists.text || '').slice(0, 60) + '» رايح لـ' + (toRef || '—') + (reason ? (' — والسبب: ' + reason) : '');
      try { D.db.prepare("INSERT OR IGNORE INTO agent_notifications(agent_code,task_id,type,text,created_at) VALUES('owner',?,'decision_routed',?,?)").run('decision-' + id, notif, nowIso); } catch (e) { console.error('decision notif', e && e.message); }
    }
    try { D.audit(u.username, 'decision_analyzed', 'decisions', String(id), { opinions: wrote, to_ref: toRef }); } catch (e) { console.error('audit', e && e.message); }
    const row = D.db.prepare('SELECT id,title,text,dept,status,analysis,to_ref,routing_reason,analyzed_at,needs_analysis FROM decisions WHERE id=?').get(id);
    const ops = D.db.prepare('SELECT advisor_code,opinion,warning,recommendation,created_at FROM decision_opinions WHERE decision_id=? ORDER BY id').all(id);
    send(res, 200, { ok: true, decision: row, opinions: ops, notification: notif }); return true;
  }
  if (p[1] === 'decisions') {
    if (!isOwnerUser(u)) throw forbid('شاشة المقر للمالك بس');
    if (method === 'GET') {
      let rows = [];
      let pending = false; try { pending = new URL(req.url, 'http://x').searchParams.get('pending') === '1'; } catch (e) { pending = false; }
      try { rows = D.db.prepare('SELECT id,title,text,dept,status,decided_by,decided_at,holder,created_at,needs_analysis,analysis,to_ref,routing_reason,analyzed_at FROM decisions' + (pending ? ' WHERE COALESCE(needs_analysis,1)=1' : '') + ' ORDER BY id DESC').all(); }
      catch (e) { console.error('decisions read', e && e.message); rows = []; }
      try { const all = D.db.prepare('SELECT decision_id,advisor_code,opinion,warning,recommendation,created_at FROM decision_opinions ORDER BY id').all();
        rows = rows.map(function (r) { r.opinions = all.filter(function (o) { return String(o.decision_id) === String(r.id); }); return r; }); } catch (e) { console.error('opinions join', e && e.message); }
      send(res, 200, { decisions: rows, pending: pending }); return true;
    }
    const b = await readBody(req);
    const title = String((b && b.title) || '').trim();
    const body = String((b && (b.body || b.text)) || '').trim();
    const dept = classifyDept(title + ' ' + body);   // القسم بيتحدد تلقائيًا من الكلام
    const DEPTS = ['ops', 'sales', 'acc', 'maint', 'sec', 'it', 'mkt', 'exec'];
    if (!title) throw bad('اكتب عنوان القرار');
    if (!body) throw bad('اكتب نص القرار');

    const nowIso = new Date().toISOString();
    const ins = D.db.prepare("INSERT INTO decisions(title,text,dept,status,source,created_at,holder) VALUES(?,?,?,'جديد','decisions.html',?,?)").run(title, body, dept, nowIso, String(u.name || u.username || ''));
    try { D.audit(u.username, 'decision_create', 'decisions', String(ins.lastInsertRowid), { title: title, dept: dept }); } catch (e) { console.error('audit', e && e.message); }
    const row = D.db.prepare('SELECT id,title,text,dept,status,decided_by,decided_at,holder,created_at FROM decisions WHERE id=?').get(ins.lastInsertRowid);
    send(res, 200, { ok: true, decision: row }); return true;
  }
  if (p[1] === 'grants') {
    if (!isOwnerUser(u)) throw forbid('شاشة المقر للمالك بس');
    if (method === 'GET') { send(res, 200, { grants: activeGrants(), max: MAX_GRANTS }); return true; }
    const b = await readBody(req);
    const revId = (b && (b.revoke || b.id)) ? +(b.revoke || b.id) : 0;
    if (revId) {
      const row = D.db.prepare('SELECT * FROM hq_grants WHERE id=?').get(revId);
      if (!row) throw bad('المنح مش موجود');
      const nowIso = new Date().toISOString();
      D.db.prepare('UPDATE hq_grants SET revoked_at=?, revoked_by=? WHERE id=?').run(nowIso, u.username, revId);
      try { D.audit(u.username, 'hq_grant_revoke', 'users', String(row.username), { grant_id: revId, at: nowIso, granted_at: row.granted_at }); } catch (e) { console.error('audit', e && e.message); }
      send(res, 200, { ok: true, grants: activeGrants(), max: MAX_GRANTS }); return true;
    }
    const tgt = resolveGrantUser(b && (b.user || b.username || b.email || b.code));
    if (!tgt) throw bad('مفيش مستخدم بالكود أو الإيميل أو اسم المستخدم ده');
    if (isOwnerUser(tgt)) throw bad('ده حساب المالك نفسه — مش محتاج منح');
    if (!tgt.totp_enabled) throw bad('المستخدم ده مفعّلش التحقق بخطوتين — لازم يفعّله من حسابه الأول، وبعدها امنحه الصلاحية');
    const act = activeGrants();
    if (act.some((g) => String(g.username).toLowerCase() === String(tgt.username).toLowerCase())) throw bad('المستخدم ده عنده صلاحية بالفعل');
    if (act.length >= MAX_GRANTS) throw bad('الحد الأقصى ' + MAX_GRANTS + ' مستخدمين — الغي واحدة الأول');
    const days = +(b && b.days) || 0;
    const exp = days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
    const nowIso2 = new Date().toISOString();
    D.db.prepare('INSERT INTO hq_grants(username,granted_by,granted_at,expires_at,note) VALUES(?,?,?,?,?)').run(String(tgt.username), u.username, nowIso2, exp, 'المهام المفتوحة فقط');
    try { D.audit(u.username, 'hq_grant_add', 'users', String(tgt.username), { expires_at: exp, scope: 'open_tasks', at: nowIso2 }); } catch (e) { console.error('audit', e && e.message); }
    send(res, 200, { ok: true, grants: activeGrants(), max: MAX_GRANTS }); return true;
  }
  if (p[1] === 'agents' && method === 'GET') {
    // القراءة: توكن الوكيل أو جلسة موظف داخلي. المسار مستثنى من بوابة النسخة التجريبية فلازم حماية هنا
    const want = hbToken(), got = String(req.headers['x-aihq-token'] || '');
    const okTok = !!(want && got && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)));
    if (!okTok && !isOwnerUser(u)) throw forbid('شاشة المقر للمالك بس');
    send(res, 200, payload()); return true;
  }
  if (p[1] === 'assignment' && method === 'GET') {
    // إسناد المهام للوكلاء (٢٦١ مهمة) — الملف زي ما هو
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    let as = null;
    try { as = JSON.parse(fs.readFileSync(path.join(D.DATA_DIR, 'agent_assignment.json'), 'utf8')); } catch (e) { as = null; }
    if (!as) throw bad('ملف إسناد المهام مش موجود');
    send(res, 200, as); return true;
  }
  if (p[1] === 'standards' && method === 'GET') {
    // خريطة المعايير (٢٤ وكيل × ٩ معايير × ٩٨ بند) — الملف زي ما هو، والنسب null تفضل null («غير مقاس»)
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    let sm = null;
    try { sm = JSON.parse(fs.readFileSync(path.join(D.DATA_DIR, 'standards_map.json'), 'utf8')); } catch (e) { sm = null; }
    if (!sm) throw bad('ملف المعايير مش موجود');
    send(res, 200, sm); return true;
  }
  if (p[1] === 'hq' && method === 'GET') {
    { const gRow = isOwnerUser(u) ? null : grantOf(u); if (gRow) { const ot = openTasksFor(u); send(res, 200, { granted: true, scope: 'open_tasks', me: { username: u.username, name: u.name, dept: ot.dept }, open_tasks: ot.tasks, granted_at: gRow.granted_at, expires_at: gRow.expires_at }); return true; } }
    // شاشة المقر: الوكلاء + ملف المهام (٢٦١ مهمة) — جلسة أدمن بس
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
    let org = [];
    try {
      try { D.db.exec('ALTER TABLE employees ADD COLUMN manager_code TEXT'); } catch (e) {}
      const emps = D.db.prepare('SELECT code,name,role,status,manager_code FROM employees').all();
      const tks = D.db.prepare('SELECT assignee,status,pct,updated_at,dept FROM tasks').all();
      const by = {};
      for (const t of tks) { const k = String(t.assignee || '').trim(); if (!k) continue; (by[k] = by[k] || []).push(t); }
      org = emps.map((e) => {
        const list = by[e.code] || [];
        const done = list.filter((t) => /^(منفذ|مكتملة)$/.test(String(t.status || ''))).length;
        const pct = list.length ? Math.round(list.reduce((a, t) => a + (+t.pct || 0), 0) / list.length) : 0;
        const last = list.reduce((m, t) => Math.max(m, t.updated_at ? Date.parse(t.updated_at) : 0), 0);
        const dc = {}; list.forEach((t) => { const k = t.dept || ''; if (k) dc[k] = (dc[k] || 0) + 1; }); const dept = Object.keys(dc).sort((a, b) => dc[b] - dc[a])[0] || '';
        return { code: e.code, name: e.name, role: e.role || '', status: e.status || '', manager: e.manager_code || null, dept, tasks: list.length, done, open: list.length - done, pct, last_at: last ? new Date(last).toISOString() : null, ai: /\(AI\)/.test(String(e.name)) };
      });
    } catch (e) { org = []; }
    let tbp = {};
    try {
      const rows = D.db.prepare('SELECT code,title,status,priority,due,project,assignee,pct,requested_by,updated_at FROM tasks').all();
      for (const t of rows) { const k = String(t.assignee || '').trim(); if (!k) continue; (tbp[k] = tbp[k] || []).push({ code: t.code, title: t.title, status: t.status, priority: t.priority, due: t.due, project: t.project, pct: t.pct, by: t.requested_by || '', at: t.updated_at || '' }); }
    } catch (e) { tbp = {}; }
        let decs = [];
    try { decs = D.db.prepare('SELECT id,text,decided_by,decided_at,source,dept,task_id,artifact_url,status,needs_analysis,to_ref,routing_reason FROM decisions ORDER BY id DESC LIMIT 40').all(); } catch (e) { console.error('decisions read failed', e && e.message); decs = []; }
    let deptStats = [];
    try { deptStats = D.db.prepare("SELECT dept, COUNT(*) AS total, SUM(CASE WHEN status IN ('منفذ','مكتملة') THEN 1 ELSE 0 END) AS done FROM tasks WHERE dept IS NOT NULL AND TRIM(dept) <> '' GROUP BY dept").all(); } catch (e) { console.error('dept stats failed', e && e.message); deptStats = []; }
    let decisionStats = null;
    try { decisionStats = D.db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='جديد' THEN 1 ELSE 0 END) AS open_n, SUM(CASE WHEN status='منفذ' THEN 1 ELSE 0 END) AS done_n FROM decisions").get(); } catch (e) { console.error('decision stats failed', e && e.message); }
    let project = null;
    try {
      const pt = D.db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='منفذ' THEN 1 ELSE 0 END) AS done FROM dev_plan").get() || { total: 0, done: 0 };
      const tk = D.db.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('منفذ','منفذة','مكتملة') THEN 1 ELSE 0 END) AS done FROM tasks").get() || { total: 0, done: 0 };
      const ov = D.db.prepare("SELECT COUNT(*) AS n FROM tasks t JOIN dev_plan p ON p.id = CAST(t.plan_item AS INTEGER) WHERE t.status IN ('منفذ','منفذة','مكتملة') AND p.status = 'منفذ'").get() || { n: 0 };
      const ptot = +pt.total || 0, pdone = +pt.done || 0, ttot = +tk.total || 0, tdone = +tk.done || 0, ovl = +ov.n || 0;
      const total = ptot + ttot - ovl, done = pdone + tdone - ovl;
      project = { plan_total: ptot, plan_done: pdone, tasks_total: ttot, tasks_done: tdone, overlap: ovl, total: total, done: done, open: total - done, pct: total ? Math.round(done * 100 / total) : 0 };
    } catch (e) { console.error('project pct failed', e && e.message); project = null; }
    let advisors = [], warnings = [], opinions = [];
    try {
      const adv = D.db.prepare("SELECT code,name,role,status,notes FROM employees WHERE role = 'advisor' ORDER BY code").all();
      let ws = [];
      try { ws = D.db.prepare('SELECT id,advisor_code,kind,text,where_at,action,status,decision_id,created_at FROM advisor_warnings ORDER BY id DESC LIMIT 60').all(); } catch (e) { ws = []; }
      try { opinions = D.db.prepare('SELECT id,decision_id,advisor_code,opinion,warning,created_at FROM decision_opinions ORDER BY id DESC LIMIT 200').all(); } catch (e) { opinions = []; }
      advisors = adv.map((e) => { const mine = ws.filter((w) => String(w.advisor_code) === String(e.code)); return { code: e.code, name: e.name, brief: e.notes || '', status: e.status || '', warnings: mine.length, last_warning: mine[0] || null }; });
      warnings = ws;
    } catch (e) { console.error('advisors read failed', e && e.message); advisors = []; warnings = []; }
    let allTasks = [];
    try { allTasks = D.db.prepare('SELECT code,title,status,dept,assignee,created_at,done_at,updated_at,due,pct FROM tasks').all(); } catch (e) { console.error('all tasks read failed', e && e.message); allTasks = []; }
    send(res, 200, Object.assign({}, pl, { tasks: tf, org, tasks_by_person: tbp, decisions: decs, dept_stats: deptStats, all_tasks: allTasks, advisors: advisors, warnings: warnings, opinions: opinions, project: project, decision_stats: decisionStats })); return true;
  }
  if (p[1] === 'close' && p[2] === 'tick') {
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    const report = require('./aiclose').closeTick();
    console.log('daily-close tick', JSON.stringify({ closed: report.closed_now, late: report.late_now }));
    send(res, 200, { ok: true, report: report }); return true;
  }
  if (p[1] === 'close' && p[2] === 'report') {
    if (!u || u.role !== 'admin') throw forbid('للأدمن فقط');
    const b0 = req._b0 || await readBody(req); const dry = !!(b0 && b0.dry);
    const r = await require('./aiclose').dailyRun('manual', { dry: dry });
    send(res, 200, { ok: true, text: r.text, to: r.to, sent: r.sent, err: r.err, dry: r.dry, report: r.report }); return true;
  }
  if (p[1] === 'notifs' && (p[2] || '') === '' && method === 'GET') {
    if (!u) throw forbid('لازم تسجيل دخول');
    try { D.db.exec("CREATE TABLE IF NOT EXISTS agent_notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, agent_code TEXT, task_id TEXT, type TEXT, text TEXT, read_at TEXT, created_at TEXT)"); } catch (e) { console.error('notif table', e && e.message); }
    try { D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS agent_notifs_uniq ON agent_notifications(agent_code, task_id, type)"); } catch (e) {}
    try {
      const now = new Date().toISOString();
      const rows = D.db.prepare("SELECT code,title,status,assignee,due FROM tasks WHERE TRIM(COALESCE(assignee,'')) <> ''").all();
      const ins = D.db.prepare("INSERT OR IGNORE INTO agent_notifications(agent_code,task_id,type,text,created_at) VALUES(?,?,?,?,?)");
      for (const t of rows) {
        if (/^(منفذ|منفذة|مكتملة)$/.test(String(t.status || ''))) continue;
        ins.run(String(t.assignee).trim(), String(t.code), 'assign', 'مهمة مسندة لك: ' + String(t.title || t.code) + (t.due ? (' • الموعد ' + String(t.due)) : ''), now);
      }
      const today = now.slice(0, 10);
      const ags = D.db.prepare("SELECT assignee, COUNT(*) AS n FROM tasks WHERE TRIM(COALESCE(assignee,'')) <> '' AND status NOT IN ('منفذ','منفذة','مكتملة') GROUP BY assignee").all();
      for (const g of ags) ins.run(String(g.assignee), 'digest-' + today, 'digest', 'ملخص الصبح: عندك ' + (+g.n || 0) + ' مهمة مفتوحة', now);
    } catch (e) { console.error('notif backfill failed', e && e.message); }
    let list = [], unread = 0, per = [];
    try {
      list = D.db.prepare("SELECT id,agent_code,task_id,type,text,read_at,created_at FROM agent_notifications ORDER BY id DESC LIMIT 200").all();
      unread = (D.db.prepare("SELECT COUNT(*) AS n FROM agent_notifications WHERE read_at IS NULL").get() || { n: 0 }).n;
      per = D.db.prepare("SELECT agent_code, COUNT(*) AS total, SUM(CASE WHEN read_at IS NULL THEN 1 ELSE 0 END) AS unread FROM agent_notifications GROUP BY agent_code").all();
    } catch (e) { console.error('notif read failed', e && e.message); }
    send(res, 200, { notifications: list, unread: unread, per_agent: per }); return true;
  }
  if (p[1] === 'notifs' && p[2] === 'read' && method === 'POST') {
    if (!u) throw forbid('لازم تسجيل دخول');
    const b = req._b0 || await readBody(req); const now = new Date().toISOString();
    try {
      if (b && b.all) D.db.prepare('UPDATE agent_notifications SET read_at=? WHERE read_at IS NULL').run(now);
      else if (b && b.id) D.db.prepare('UPDATE agent_notifications SET read_at=? WHERE id=?').run(now, +b.id);
    } catch (e) { console.error('notif mark failed', e && e.message); }
    send(res, 200, { ok: true }); return true;
  }
  if (p[1] === 'aliases') {   // 2026-12-06: خريطة مفاتيح النبض المجزّأة بمفاتيح اللّايوت — للمالك
    if (!isOwnerUser(u)) throw forbid('خريطة مفاتيح الوكلاء للمالك بس');
    if (method === 'GET') { const am = aliasMap(); send(res, 200, { aliases: Object.entries(am).map(([agent_key, layout_id]) => ({ agent_key, layout_id })), layout: Array.from(layoutKeys(layout()).ids) }); return true; }
    const b = await readBody(req);
    const key = String((b && (b.agent_key || b.key)) || '').trim();
    if (!key) throw bad('اكتب مفتاح النبض');
    if (b && b.remove) { D.db.prepare('DELETE FROM agent_alias WHERE agent_key=?').run(key); D.bump(); send(res, 200, { ok: true, removed: key }); return true; }
    const target = String((b && (b.layout_id || b.agent || b.to)) || '').trim();
    if (!layoutKeys(layout()).ids.has(target)) throw bad('مفتاح اللّايوت مش موجود');
    const nowIso = new Date().toISOString();
    D.db.prepare('INSERT INTO agent_alias(agent_key,layout_id,note,created_at,created_by) VALUES(?,?,?,?,?) ON CONFLICT(agent_key) DO UPDATE SET layout_id=excluded.layout_id, note=excluded.note, created_at=excluded.created_at, created_by=excluded.created_by').run(key, target, String((b && b.note) || '').slice(0, 200) || null, nowIso, String(u.username || ''));
    try { D.audit(u.username, 'aihq_alias', 'aihq', key, { layout_id: target }); } catch (e) { console.error('audit', e && e.message); }
    D.bump();
    send(res, 200, { ok: true, agent_key: key, layout_id: target }); return true;
  }
  if (p[1] === 'heartbeat' && method === 'POST') {
    const want = hbToken();
    if (!want) throw forbid('التوكن لسه ما اتولدش');
    const got = String(req.headers['x-aihq-token'] || '');
    if (!got || got.length !== want.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) throw forbid('توكن غير صحيح');
    const b = await readBody(req);
    const list = Array.isArray(b && b.agents) ? b.agents : [];
    if (!list.length) throw bad('مفيش وكلاء في الطلب');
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

module.exports = { route, payload, ensureToken, hbToken, isOwnerUser, classifyDept };
