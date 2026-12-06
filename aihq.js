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
  const byKey = Object.fromEntries(rows.map(r => [r.agent_key, r]));
  const todos = D.db.prepare('SELECT * FROM agent_todos ORDER BY agent_key, todo_id').all();
  const todoBy = {};
  for (const t of todos) (todoBy[t.agent_key] = todoBy[t.agent_key] || []).push({ id: t.todo_id, title: t.title, status: t.status, owner: t.owner, updated_at: t.updated_at });
  const seen = new Set();
  const agents = (L.agents || []).map(a => {
    const key = a.id || a.code;
    seen.add(key);
    const r = byKey[key];
    const d = r ? deriveState(r, nowMs) : { state: 'stopped', label: 'واقف', stale: true };
    const noPulse = d.stale;   // مفيش نبض حديث = «لا يوجد نبض»، مش «واقف»
    return Object.assign({}, a, {
      status: noPulse ? 'idle' : d.state,
      status_label: noPulse ? 'لا يوجد نبض' : ((r && String(r.state_label || '').trim()) || d.label),
      state_source: 'derived',
      current_task: r && !d.stale ? (r.current_task || '') : (r ? '' : 'مفيش heartbeat'),
      has_pulse: !!(r && !d.stale),
      pulse_label: (r && !d.stale) ? 'نبض حديث' : 'لا يوجد نبض',
      last_heartbeat: r ? r.last_heartbeat : null,
      todos: todoBy[key] || []
    });
  });
  let hidden_stale = 0;
  for (const r of rows) {
    if (seen.has(r.agent_key)) continue;
    const d = deriveState(r, nowMs);
    // صفوف مش في اللّايوت ومفيهاش نبض حديث = بيانات قديمة، مش وكلاء على الشاشة
    if (d.stale) { hidden_stale++; continue; }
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
    hidden_stale,
    agents
  };
}

async function route({ req, res, p, method, send, readBody, bad, forbid, u }) {
  if (p[0] !== 'aihq') return false;
  if (p[1] === 'agents' && method === 'GET') {
    // القراءة: توكن الوكيل أو جلسة موظف داخلي. المسار مستثنى من بوابة النسخة التجريبية فلازم حماية هنا
    const want = hbToken(), got = String(req.headers['x-aihq-token'] || '');
    const okTok = !!(want && got && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want)));
    const staff = !!(u && ['portal', 'driver', 'applicant', 'agent'].indexOf(String(u.role)) < 0);
    if (!okTok && !staff) throw forbid('توكن غير صحيح');
    send(res, 200, payload()); return true;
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
    D.tx(() => {
      for (const a of list) {
        const key = String(a.agent_key || a.key || a.id || '').trim();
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

module.exports = { route, payload, ensureToken, hbToken };
