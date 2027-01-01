'use strict';
// ============================================================================
// قناة تنسيق كلود ↔ الوكيل — تيست بس (قرار محمد 2026-12-17)
//   POST /api/coord/send   {from, kind, text, ref}   ← الهيدر x-coord-key
//   GET  /api/coord/inbox?since=<id>&to=<agent|claude>
// التوكن: عشوائي، بيتولد أول مرة ويتخزن في إعدادات القاعدة (settings.coord_key) — مش في الكود ولا في الشات.
// ⚠️ لازم تتحمي قبل أي استخدام على برود (HTTPS + تدوير المفتاح + حد أشد).
// ============================================================================
const D = require('./db');
const crypto = require('node:crypto');

const MAX_TEXT = 8000;
const RATE = { max: 30, winMs: 60000 };
const HITS = new Map();

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_coord (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, sender TEXT NOT NULL, kind TEXT NOT NULL,
    text TEXT NOT NULL, ref TEXT, to_agent TEXT NOT NULL)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS dz_coord_to_idx ON dz_coord(to_agent, id)');
  _ready = true;
}
function key() {
  ensure();
  let k = null;
  try { const r = D.db.prepare("SELECT v FROM settings WHERE k='coord_key'").get(); if (r && r.v) k = String(r.v).replace(/^"|"$/g, ''); } catch (e) {}
  if (!k) {
    k = crypto.randomBytes(24).toString('base64url');
    try { D.db.prepare("INSERT INTO settings(k,v) VALUES('coord_key',?)").run(JSON.stringify(k)); } catch (e) { try { D.db.prepare("UPDATE settings SET v=? WHERE k='coord_key'").run(JSON.stringify(k)); } catch (e2) {} }
    try { D.bump(); } catch (e) { /* الكاش مايوقفش الكتابة */ }   // SETTINGS-RAW-WRITES-11 (١ يناير ٢٠٢٧): كتابة خام لازم تلغي كاش الإعدادات، وإلا القيمة تفضل مخفية عن كل الشاشات
  }
  return k;
}
function limited(ip) {
  const now = Date.now(); const a = (HITS.get(ip) || []).filter((t) => now - t < RATE.winMs);
  a.push(now); HITS.set(ip, a);
  if (HITS.size > 2000) HITS.clear();
  return a.length > RATE.max;
}

async function route({ req, res, p, method, send, readBody, ip }) {
  if (p[0] !== 'coord') return false;
  ensure();
  const given = String(req.headers['x-coord-key'] || '');
  const want = key();
  if (!given || given.length !== want.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(want))) {
    return send(res, 401, { ok: false, error: 'مفتاح التنسيق غلط أو ناقص' }), true;
  }
  if (limited(String(ip || '-'))) return send(res, 429, { ok: false, error: 'محاولات كتير — استنى دقيقة' }), true;

  if (method === 'POST' && p[1] === 'send') {
    const b = (await readBody(req, 32 * 1024)) || {};
    const from = String(b.from || '').trim().slice(0, 40);
    const kind = String(b.kind || 'note').trim().slice(0, 30);
    const text = String(b.text || '').trim();
    const ref = b.ref == null ? null : String(b.ref).slice(0, 120);
    if (!from) return send(res, 400, { ok: false, error: 'from مطلوب' }), true;
    if (!text) return send(res, 400, { ok: false, error: 'text مطلوب' }), true;
    if (text.length > MAX_TEXT) return send(res, 400, { ok: false, error: 'النص أطول من ' + MAX_TEXT + ' حرف' }), true;
    const to = from === 'claude' ? 'agent' : 'claude';
    const id = Number(D.db.prepare('INSERT INTO dz_coord(at,sender,kind,text,ref,to_agent) VALUES(?,?,?,?,?,?)')
      .run(D.now(), from, kind, text, ref, to).lastInsertRowid);
    return send(res, 200, { ok: true, id, to, at: D.now() }), true;
  }
  if (method === 'GET' && p[1] === 'inbox') {
    const q = new URL(req.url, 'http://x').searchParams;
    const since = Number(q.get('since') || 0) || 0;
    const to = String(q.get('to') || '').trim();
    const rows = to
      ? D.db.prepare('SELECT * FROM dz_coord WHERE id>? AND to_agent=? ORDER BY id ASC LIMIT 200').all(since, to)
      : D.db.prepare('SELECT * FROM dz_coord WHERE id>? ORDER BY id ASC LIMIT 200').all(since);
    return send(res, 200, { ok: true, since, to: to || null, count: rows.length, messages: rows }), true;
  }
  if (method === 'GET' && p[1] === 'health') return send(res, 200, { ok: true, table: 'dz_coord', max_text: MAX_TEXT }), true;
  return send(res, 404, { ok: false, error: 'مسار غير معروف' }), true;
}

module.exports = { route, ensure, key, MAX_TEXT };
