/* ==========================================================================
   requests.js — سجل الطلبات والأوامر بين محمد والنظام (staff بس)
   API:
     GET    /api/requests?status=&q=&from=&to=   → { items, counts }
     GET    /api/requests/:id                    → { item, events }
     POST   /api/requests   { title, details?, source?, status?, owner_label?, source_ref? }
     PUT    /api/requests/:id { status?, owner_label?, title?, details?, note? }
   كل تغيير بينكتب في dz_request_events — السجل ملحق (append-only).
   ========================================================================== */
'use strict';

const D = require('./db');

function ensure() {
  D.db.exec(`
    CREATE TABLE IF NOT EXISTS dz_requests(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'system' CHECK(source IN ('telegram','system','agent')),
      source_ref TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','working','waiting','done')),
      owner_label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      done_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_dz_requests_status ON dz_requests(status);
    CREATE INDEX IF NOT EXISTS idx_dz_requests_updated ON dz_requests(updated_at DESC);
    CREATE TABLE IF NOT EXISTS dz_request_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL REFERENCES dz_requests(id) ON DELETE CASCADE,
      at TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'note',
      from_status TEXT,
      to_status TEXT,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_dz_request_events_req ON dz_request_events(request_id, id);
  `);
  // هجرة: عمود خطة الخطوات المرقمة (JSON). إضافة عمود فقط — الصفوف القديمة تاخد '[]' ومفيش أي إعادة كتابة
  try { const cols = D.db.prepare('PRAGMA table_info(dz_requests)').all().map(function (c) { return c.name; }); if (cols.indexOf('plan_lines') < 0) D.db.exec("ALTER TABLE dz_requests ADD COLUMN plan_lines TEXT NOT NULL DEFAULT '[]'"); } catch (e) { console.error('plan_lines migrate: ' + (e && e.message)); }
}
ensure();

const STATUSES = ['new', 'working', 'waiting', 'done'];
const SOURCES = ['telegram', 'system', 'agent'];

/* بداية يوم (00:00) بتوقيت القاهرة كلحظة UTC بصيغة created_at ('YYYY-MM-DD HH:MM:SS').
   بنستخدم Intl (قاعدة tz كاملة) فالتوقيت الصيفي في مصر محسوب صح (UTC+2 شتاء، UTC+3 صيف). */
const CAIRO = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function cairoParts(ms) {
  const o = {};
  for (const x of CAIRO.formatToParts(new Date(ms))) o[x.type] = x.value;
  return o;
}
function cairoDayStartUtc(ymd, plusDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
  if (!m) return null;
  const base = Date.UTC(+m[1], +m[2] - 1, +m[3] + (plusDays || 0));
  const b = new Date(base);
  const want = b.getUTCFullYear() + '-' + String(b.getUTCMonth() + 1).padStart(2, '0') + '-' + String(b.getUTCDate()).padStart(2, '0');
  const chk = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (chk.getUTCMonth() !== +m[2] - 1 || chk.getUTCDate() !== +m[3]) return null; /* تاريخ مش موجود زي 31/02 */
  const dayOf = (t) => { const c = cairoParts(t); return c.year + '-' + c.month + '-' + c.day; };
  /* أول لحظة التاريخ فيها = want بتوقيت القاهرة (يغطي يوم بداية التوقيت الصيفي اللي مفيهوش 00:00) */
  for (const off of [3, 2]) {
    const t = base - off * 3600000;
    if (dayOf(t) === want && dayOf(t - 3600000) !== want) return new Date(t).toISOString().slice(0, 19).replace('T', ' ');
  }
  return null;
}
function actorOf(u) {
  return String((u && (u.name || u.full_name || u.username)) || '');
}
/* خطة الخطوات المرقمة: مصفوفة [{text, done}]. الخطوة الحالية = أول خطوة مش متممة (تتشتق، مش مخزنة). */
function parsePlan(v) {
  if (v == null || v === '') return { json: '[]' };
  let arr = v;
  if (typeof v === 'string') { try { arr = JSON.parse(v); } catch (e) { return { err: 'الخطة مش JSON صالح' }; } }
  if (!Array.isArray(arr)) return { err: 'الخطة لازم تكون مصفوفة خطوات' };
  if (arr.length > 50) return { err: 'الخطة طويلة (الحد ٥٠ خطوة)' };
  const out = [];
  for (const s of arr) {
    const text = String((s && s.text) || '').trim().slice(0, 500);
    if (text) out.push({ text: text, done: !!(s && s.done) });
  }
  return { json: JSON.stringify(out) };
}
function planOf(row) {
  let arr = [];
  try { arr = JSON.parse((row && row.plan_lines) || '[]'); } catch (e) { arr = []; }
  if (!Array.isArray(arr)) arr = [];
  const idx = arr.findIndex(function (s) { return !s.done; });
  return { lines: arr, total: arr.length, done: arr.filter(function (s) { return s.done; }).length, current_no: idx < 0 ? null : idx + 1, current: idx < 0 ? null : String((arr[idx] || {}).text || '') };
}
function addEvent(requestId, actor, kind, fromStatus, toStatus, note) {
  D.db.prepare(
    'INSERT INTO dz_request_events(request_id, at, actor, kind, from_status, to_status, note) VALUES (?,?,?,?,?,?,?)'
  ).run(requestId, D.now(), actor || '', kind, fromStatus || null, toStatus || null, note || '');
}
function itemWithEvents(id) {
  const item = D.db.prepare('SELECT * FROM dz_requests WHERE id = ?').get(id);
  if (!item) return null;
  const pl = planOf(item);
  item.plan = pl.lines; item.plan_total = pl.total; item.plan_done = pl.done; item.current_no = pl.current_no; item.current_step = pl.current;
  const events = D.db.prepare('SELECT * FROM dz_request_events WHERE request_id = ? ORDER BY id').all(id);
  return { item, events };
}

async function route({ req, res, url, p, method, send, readBody, bad, forbid, nf, u }) {
  if (p[0] !== 'requests') return false;

  // قرار محمد: سجل الطلبات والأوامر للإدارة فقط، مش لكل حساب موظف
  const canSee = !!(u && (u.is_owner || ['admin', 'executive'].indexOf(String(u.role)) >= 0));
  if (!canSee) throw forbid('سجل الطلبات للإدارة بس (مدير النظام أو التنفيذي)');

  /* ---- قائمة + عدادات ---- */
  if (p.length === 1 && method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    const status = (url.searchParams.get('status') || '').trim();
    const from = (url.searchParams.get('from') || '').trim();
    const to = (url.searchParams.get('to') || '').trim();
    const where = [], args = [];
    if (status) {
      if (STATUSES.indexOf(status) < 0) throw bad('حالة غير معروفة');
      where.push('status = ?'); args.push(status);
    }
    if (q) {
      where.push('(title LIKE ? OR details LIKE ? OR owner_label LIKE ? OR ref LIKE ?)');
      const like = '%' + q + '%';
      args.push(like, like, like, like);
    }
    /* التاريخ بتوقيت القاهرة: من = بداية يوم "من"، لـ = قبل بداية اليوم اللي بعد "لـ" (نهاية اليوم شاملة) */
    if (from) { const a = cairoDayStartUtc(from, 0); if (!a) throw bad('تاريخ "من" غير صحيح'); where.push('datetime(created_at) >= ?'); args.push(a); }
    if (to) { const b2 = cairoDayStartUtc(to, 1); if (!b2) throw bad('تاريخ "لـ" غير صحيح'); where.push('datetime(created_at) < ?'); args.push(b2); }
    const items = D.db.prepare(
      'SELECT * FROM dz_requests' + (where.length ? ' WHERE ' + where.join(' AND ') : '') +
      " ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'working' THEN 1 WHEN 'waiting' THEN 2 ELSE 3 END, updated_at DESC LIMIT 500"
    ).all(...args);
    const counts = { new: 0, working: 0, waiting: 0, done: 0 };
    for (const r of D.db.prepare('SELECT status, COUNT(*) AS n FROM dz_requests GROUP BY status').all()) counts[r.status] = r.n;
    send(res, 200, { items, counts });
    return true;
  }

  /* ---- إضافة ---- */
  if (p.length === 1 && method === 'POST') {
    const b = (await readBody(req)) || {};
    const title = String(b.title || '').trim();
    if (!title) throw bad('نص الطلب مطلوب');
    if (title.length > 500) throw bad('نص الطلب طويل (الحد ٥٠٠ حرف)');
    const details = String(b.details || '').trim();
    const source = SOURCES.indexOf(b.source) >= 0 ? b.source : 'system';
    const status = b.status ? String(b.status) : 'new';
    if (STATUSES.indexOf(status) < 0) throw bad('حالة غير معروفة');
    const owner = String(b.owner_label || '').trim();
    const srcRef = String(b.source_ref || '').trim();
    const pl = parsePlan(b.plan_lines); if (pl.err) throw bad(pl.err);
    const actor = actorOf(u);
    const id = D.tx(() => {
      const now = D.now();
      const r = D.db.prepare(
        'INSERT INTO dz_requests(ref, title, details, source, source_ref, status, owner_label, plan_lines, created_at, updated_at, done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
      ).run('', title, details, source, srcRef, status, owner, pl.json, now, now, status === 'done' ? now : null);
      const newId = Number(r.lastInsertRowid);
      D.db.prepare("UPDATE dz_requests SET ref = 'REQ-' || printf('%03d', id) WHERE id = ?").run(newId);
      addEvent(newId, actor, 'created', null, status, '');
      return newId;
    });
    D.bump();
    const out = itemWithEvents(id);
    // قرار Main 01:12: الطلب الجديد يوصل للإدارة العليا ومدير التشغيل
    try { const NT = require('./notify'); const rf = out && out.item ? out.item.ref : '';
      NT.safe(() => NT.notify(NT.staffExact(['admin', 'executive', 'ops_mgr']).filter(x => !u || x !== u.id), { title: 'طلب جديد', body: ('#' + rf + ' ' + title).slice(0, 220), url: '/staff/#/requests', tag: 'req-' + id, kind: 'request_new', ref_type: 'dz_requests', ref_code: rf })); } catch {}
    send(res, 200, out);
    return true;
  }

  const id = parseInt(p[1] || '', 10);
  if (!id || String(id) !== String(p[1])) { if (p.length > 1) throw nf('الطلب مش موجود'); return false; }

  /* ---- تفاصيل ---- */
  if (p.length === 2 && method === 'GET') {
    const out = itemWithEvents(id);
    if (!out) throw nf('الطلب مش موجود');
    send(res, 200, out);
    return true;
  }

  /* ---- تحديث ---- */
  if (p.length === 2 && (method === 'PUT' || method === 'PATCH' || method === 'POST')) {
    const cur = D.db.prepare('SELECT * FROM dz_requests WHERE id = ?').get(id);
    if (!cur) throw nf('الطلب مش موجود');
    const b = (await readBody(req)) || {};
    const actor = actorOf(u);
    const events = [];
    const sets = [], args = [];

    if (b.status !== undefined) {
      const st = String(b.status);
      if (STATUSES.indexOf(st) < 0) throw bad('حالة غير معروفة');
      if (st !== cur.status) {
        sets.push('status = ?'); args.push(st);
        sets.push('done_at = ?'); args.push(st === 'done' ? D.now() : null);
        events.push(['status', cur.status, st, '']);
      }
    }
    if (b.owner_label !== undefined) {
      const ow = String(b.owner_label || '').trim();
      if (ow !== cur.owner_label) {
        sets.push('owner_label = ?'); args.push(ow);
        events.push(['owner', null, null, ow]);
      }
    }
    if (b.title !== undefined) {
      const t = String(b.title || '').trim();
      if (!t) throw bad('نص الطلب مطلوب');
      if (t !== cur.title) { sets.push('title = ?'); args.push(t); events.push(['edit', null, null, 'اتعدّل نص الطلب']); }
    }
    if (b.details !== undefined) {
      const d2 = String(b.details || '').trim();
      if (d2 !== cur.details) { sets.push('details = ?'); args.push(d2); events.push(['edit', null, null, 'اتعدّلت التفاصيل']); }
    }
    if (b.plan_lines !== undefined) {
      const pl = parsePlan(b.plan_lines); if (pl.err) throw bad(pl.err);
      if (pl.json !== String(cur.plan_lines || '[]')) {
        const np = planOf({ plan_lines: pl.json });
        sets.push('plan_lines = ?'); args.push(pl.json);
        events.push(['plan', null, null, 'الخطة: ' + np.total + ' خطوة، ' + np.done + ' متممة' + (np.current ? ' — الحالية: ' + np.current : ' — خلصت')]);
      }
    }
    if (b.note !== undefined && String(b.note).trim()) {
      events.push(['note', null, null, String(b.note).trim().slice(0, 1000)]);
    }
    if (!events.length) {
      send(res, 200, itemWithEvents(id));
      return true;
    }
    D.tx(() => {
      if (sets.length) {
        sets.push('updated_at = ?'); args.push(D.now());
        D.db.prepare('UPDATE dz_requests SET ' + sets.join(', ') + ' WHERE id = ?').run(...args, id);
      }
      for (const [kind, fs, ts, note] of events) addEvent(id, actor, kind, fs, ts, note);
    });
    D.bump();
    send(res, 200, itemWithEvents(id));
    return true;
  }

  return false;
}

module.exports = { route, ensure };
