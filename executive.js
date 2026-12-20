'use strict';
/* ==========================================================================
   executive.js — البنية التحتية لشاشة المدير التنفيذي (test فقط لحد ما محمد يوافق)
   POST /api/aihq/executive   (توكن x-aihq-token)  { tasks: [...] } أو مصفوفة مباشرة أو مهمة واحدة
        كل مهمة: id, title, status, date, request, plan, steps[]
        (بيقبل كمان المفاتيح العربية: العنوان/الحالة/التاريخ/الطلب/الخطة/الخطوات)
   GET  /api/aihq/executive   (نفس التوكن أو جلسة موظف)  → { tasks, requests, counts, served_at }
        requests = آخر صفوف dz_requests (طلبات محمد) عشان تظهر في الشاشة
   الجدول: dz_exec_tasks (id نصي، upsert بالمعرّف)
   ========================================================================== */
const crypto = require('crypto');
const D = require('./db');

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_exec_tasks(
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    task_date TEXT,
    request TEXT NOT NULL DEFAULT '',
    plan TEXT NOT NULL DEFAULT '',
    steps TEXT NOT NULL DEFAULT '[]',
    source TEXT NOT NULL DEFAULT 'agent',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS idx_dz_exec_tasks_status ON dz_exec_tasks(status)');
  D.db.exec('CREATE INDEX IF NOT EXISTS idx_dz_exec_tasks_date ON dz_exec_tasks(task_date DESC)');
}
ensure();

function hbToken() {   // توكن AI HQ من خزنة الأسرار (مشفّر ومتسجل الوصول) — باتش مرحلة (د)
  return require('./secrets').get('aihq_hb_token', { actor: 'system', why: 'executive api token check' });
}
function tokenOk(req) {
  const want = hbToken();
  if (!want) return false;
  const got = String(req.headers['x-aihq-token'] || '');
  if (!got || got.length !== String(want).length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(String(want))); } catch { return false; }
}

function pick(o) {
  for (let i = 1; i < arguments.length; i++) {
    const k = arguments[i];
    if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k];
  }
  return '';
}
const txt = (v, n) => String(v === undefined || v === null ? '' : v).trim().slice(0, n || 500);

// الخطوات: مصفوفة نصوص أو كائنات {title|text|label, status|done, note}
function normSteps(v) {
  let arr = v;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch { arr = arr.split(/\r?\n/); } }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const s of arr.slice(0, 100)) {
    if (s === null || s === undefined) continue;
    if (typeof s === 'string') { const t = txt(s, 400); if (t) out.push({ text: t, done: false }); continue; }
    if (typeof s !== 'object') continue;
    const text = txt(pick(s, 'text', 'title', 'label', 'name', 'step'), 400);
    if (!text) continue;
    const st = txt(pick(s, 'status', 'state'), 30).toLowerCase();
    const done = s.done === true || s.done === 1 || /^(done|completed|منجز|مكتمل|خلص)$/.test(st);
    out.push({ text: text, status: st || (done ? 'done' : 'pending'), done: done, note: txt(pick(s, 'note', 'notes', 'ملاحظة'), 300) });
  }
  return out;
}

function normalize(t, i) {
  if (!t || typeof t !== 'object') return null;
  const id = txt(pick(t, 'id', 'task_id', 'key', 'كود'), 80) || ('T-' + (i + 1));
  const title = txt(pick(t, 'title', 'name', 'العنوان', 'عنوان'), 300);
  const status = txt(pick(t, 'status', 'state', 'الحالة', 'حالة'), 40) || 'new';
  const date = txt(pick(t, 'date', 'due', 'task_date', 'التاريخ', 'تاريخ'), 40);
  const request = txt(pick(t, 'request', 'request_id', 'req', 'الطلب'), 200);
  const plan = txt(pick(t, 'plan', 'الخطة', 'خطة'), 4000);
  const steps = normSteps(pick(t, 'steps', 'الخطوات', 'خطوات'));
  if (!title && !request && !steps.length) return null;
  return { id: id, title: title, status: status, date: date, request: request, plan: plan, steps: steps };
}

function listTasks(limit) {
  const rows = D.db.prepare('SELECT * FROM dz_exec_tasks ORDER BY COALESCE(task_date, updated_at) DESC, updated_at DESC LIMIT ?').all(Math.min(Math.max(Number(limit) || 200, 1), 500));
  return rows.map(r => ({
    id: r.id, title: r.title, status: r.status, date: r.task_date || '', request: r.request,
    plan: r.plan, steps: (() => { try { return JSON.parse(r.steps); } catch { return []; } })(),
    source: r.source, created_at: r.created_at, updated_at: r.updated_at
  }));
}

function listRequests(limit) {
  try {
    const rows = D.db.prepare('SELECT id, ref, title, status, owner_label, source, plan_lines, created_at, updated_at, done_at FROM dz_requests ORDER BY updated_at DESC LIMIT ?').all(Math.min(Math.max(Number(limit) || 50, 1), 200));
    return rows.map(r => ({
      id: r.id, ref: r.ref, title: r.title, status: r.status, owner: r.owner_label || '', source: r.source || '',
      plan_lines: (() => { try { return JSON.parse(r.plan_lines || '[]'); } catch { return []; } })(),
      created_at: r.created_at, updated_at: r.updated_at, done_at: r.done_at || null
    }));
  } catch (e) { return []; }
}

function countsOf(tasks) {
  const c = { total: tasks.length };
  for (const t of tasks) { const k = String(t.status || 'new'); c[k] = (c[k] || 0) + 1; }
  return c;
}

async function route({ req, res, p, method, send, readBody, bad, forbid, u }) {
  if (p[0] !== 'aihq' || p[1] !== 'executive') return false;
  const url = new URL(req.url, 'http://x');

  if (method === 'GET') {
    // القراءة: نفس توكن الوكيل، أو موظف داخلي داخل السيستم
    const staff = !!(u && ['portal', 'driver', 'applicant', 'agent'].indexOf(String(u.role)) < 0);
    if (!tokenOk(req) && !staff) throw forbid('توكن غير صحيح');
    const tasks = listTasks(url.searchParams.get('limit'));
    const requests = listRequests(url.searchParams.get('requests_limit'));
    // WP-27: ملخص توزيع أرباح الشركاء للشهر اللي فات — سطر واحد للتقرير الشهري (partners=0 يقفله)
    let partner_monthly = null;
    if (url.searchParams.get('partners') !== '0') { try { partner_monthly = require('./partners').monthlyReport(require('./partners').lastMonth(), 'EGP'); } catch (e) { partner_monthly = null; } }
    send(res, 200, {
      ok: true, version: 1, served_at: new Date().toISOString(),
      counts: countsOf(tasks), tasks: tasks, requests: requests, partner_monthly: partner_monthly
    });
    return true;
  }

  if (method === 'POST') {
    if (!tokenOk(req)) throw forbid('توكن غير صحيح');
    const b = await readBody(req);
    const raw = Array.isArray(b) ? b : (b && Array.isArray(b.tasks) ? b.tasks : (b && b.task ? [b.task] : [b]));
    const list = [];
    for (let i = 0; i < raw.length; i++) { const n = normalize(raw[i], i); if (n) list.push(n); }
    if (!list.length) throw bad('لا توجد مهام صالحة في الطلب');
    const now = new Date().toISOString();
    const up = D.db.prepare(`INSERT INTO dz_exec_tasks(id,title,status,task_date,request,plan,steps,source,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, status=excluded.status, task_date=excluded.task_date,
        request=excluded.request, plan=excluded.plan, steps=excluded.steps, source=excluded.source, updated_at=excluded.updated_at`);
    D.tx(() => {
      for (const t of list) {
        up.run(t.id, t.title, t.status, t.date || null, t.request, t.plan, JSON.stringify(t.steps), txt((b && b.source) || 'agent', 40) || 'agent', now, now);
      }
    });
    D.bump();
    send(res, 200, { ok: true, saved: list.length, ids: list.map(t => t.id), at: now });
    return true;
  }

  return false;
}

module.exports = { route, ensure, listTasks, listRequests };
