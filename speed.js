'use strict';
// ============================================================================
// speed.js — UJ-SEO-5: قياس سرعة الصفحات العامة (مسجّل، مش انطباع)
//
// اللي كان ناقص: مفيش أي قياس. الصفحات بتتولد HTML من السيرفر (seo.js) فمفيش JavaScript
// يبطّئها، لكن «مفيش JS» مش قياس — القياس هو: كل صفحة بتاخد كام مللي وبتنزل كام كيلوبايت.
//
// الموديول:
//   - بيقيس الصفحات العامة الرئيسية بطلب حقيقي على نفس السيرفر (TTFB + الحجم + الحالة).
//   - بيخزّن كل جولة في `seo_speed` عشان الاتجاه يبان مش الرقم الواحد.
//   - ميزانية السرعة من الإعدادات (`seo_speed_budget_ms` · `seo_speed_budget_kb`)، وصفر = مفيش حكم.
//   - بياخد دالة طلب من برّه (`fetch`) عشان التيست يقيس من غير سيرفر.
// ============================================================================
const D = require('./db');
const http = require('node:http');

const PATHS = ['/', '/prices', '/trucks', '/routes', '/cargo', '/faq'];
let _ok = false;

function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS seo_speed (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL, path TEXT NOT NULL, status INTEGER, ms REAL, bytes INTEGER, ok INTEGER NOT NULL DEFAULT 0, note TEXT)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS seo_speed_at ON seo_speed(at)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'speed.js:25' }); } catch (x) {} }
  _ok = true;
}

function budget() {
  const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const n = (k) => { const v = +S[k]; return Number.isFinite(v) && v > 0 ? v : 0; };
  return { ms: n('seo_speed_budget_ms'), kb: n('seo_speed_budget_kb') };
}

// طلب حقيقي على نفس السيرفر — بيرجّع الحالة والحجم والزمن
function httpFetch(base, path, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const u = new URL(path, base);
    const req = http.get({ hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, headers: { 'user-agent': 'DizielSpeedCheck/1.0', accept: 'text/html' } }, (res) => {
      let bytes = 0;
      res.on('data', (c) => { bytes += c.length; });
      res.on('end', () => {
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        resolve({ status: res.statusCode, bytes, ms, ok: res.statusCode >= 200 && res.statusCode < 400 });
      });
    });
    req.on('error', (e) => resolve({ status: 0, bytes: 0, ms: Number(process.hrtime.bigint() - t0) / 1e6, ok: false, note: e.message }));
    req.setTimeout(timeoutMs || 15000, () => { req.destroy(new Error('timeout')); });
  });
}

async function measure(opts) {
  ensure();
  const o = opts || {};
  const base = o.base || ('http://127.0.0.1:' + (process.env.PORT || 3000));
  const fetchFn = o.fetch || ((path) => httpFetch(base, path, o.timeoutMs));
  const B = budget();
  const at = D.now();
  const rows = [];
  for (const path of (o.paths || PATHS)) {
    const r = await fetchFn(path);
    const kb = Math.round((r.bytes / 1024) * 10) / 10;
    const slow = (B.ms > 0 && r.ms > B.ms) || (B.kb > 0 && kb > B.kb);
    rows.push({ path, status: r.status, ms: Math.round(r.ms * 10) / 10, bytes: r.bytes, kb, ok: !!r.ok, slow, note: r.note || null });
    try { D.db.prepare('INSERT INTO seo_speed(at,path,status,ms,bytes,ok,note) VALUES(?,?,?,?,?,?,?)').run(at, path, r.status, Math.round(r.ms * 10) / 10, r.bytes, r.ok ? 1 : 0, r.note || null); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'speed.js:66' }); } catch (x) {} }
  }
  D.bump();
  return { at, base, budget: B, rows, all_ok: rows.every((x) => x.ok), slow: rows.filter((x) => x.slow).map((x) => x.path) };
}

function history(limit) {
  ensure();
  const n = Math.min(200, Math.max(1, +limit || 30));
  const rows = D.db.prepare('SELECT * FROM seo_speed ORDER BY id DESC LIMIT ?').all(n);
  const byRun = new Map();
  for (const r of rows) { const k = r.at; if (!byRun.has(k)) byRun.set(k, []); byRun.get(k).push(r); }
  return Array.from(byRun.entries()).slice(0, 10).map(([at, list]) => ({ at, pages: list.length, avg_ms: Math.round(list.reduce((a, x) => a + (+x.ms || 0), 0) / list.length * 10) / 10, total_kb: Math.round(list.reduce((a, x) => a + (+x.bytes || 0), 0) / 1024 * 10) / 10, failed: list.filter((x) => !x.ok).length }));
}

function lastRun() {
  ensure();
  const r = D.db.prepare('SELECT at FROM seo_speed ORDER BY id DESC LIMIT 1').get();
  if (!r) return null;
  const rows = D.db.prepare('SELECT path,status,ms,bytes,ok FROM seo_speed WHERE at=? ORDER BY id').all(r.at);
  return { at: r.at, rows: rows.map((x) => ({ path: x.path, status: x.status, ms: +x.ms, kb: Math.round(x.bytes / 1024 * 10) / 10, ok: !!x.ok })) };
}

async function route({ req, res, p, method, u, send, forbid, bad }) {
  if (p[0] !== 'seo' || p[1] !== 'speed') return false;
  if (!u || !['admin', 'executive', 'sales', 'operations'].includes(u.role)) throw forbid('قياس السرعة للموظفين');
  ensure();
  if (method === 'GET' && !p[2]) return send(res, 200, { ok: true, last: lastRun(), history: history(), budget: budget() }), true;
  if (method === 'POST' && p[2] === 'run') { const out = await measure({}); return send(res, 200, Object.assign({ ok: true }, out)), true; }
  throw bad('مسار غير معروف');
}

module.exports = { ensure, measure, history, lastRun, budget, route, PATHS };
