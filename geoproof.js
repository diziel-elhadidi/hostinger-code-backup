'use strict';
// 2026-12-14 (قرار main): إثبات الموقع مع كل إجراء كتابة من تطبيق الموظفين.
// العقد: X-Geo: lat,lng,acc,ts  (ts = epoch ms). هيدر غايب أو غلط = الإجراء يكمّل عادي (skipped/invalid).
// ملاحظة: هذا الملف منفصل عن geo.js (بروكسي البحث الجغرافي) — والاسمان مختلفان عن قصد.
const D = require('./db');
const { AsyncLocalStorage } = require('node:async_hooks');
const ctx = new AsyncLocalStorage();
let ready = false;

function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS action_geo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    request_id TEXT,
    user_id INTEGER, username TEXT, role TEXT,
    entity TEXT, entity_id TEXT, action TEXT,
    lat REAL, lng REAL, acc REAL, ts_ms INTEGER, ts_skew_ms INTEGER,
    ip TEXT, ua TEXT, is_test INTEGER NOT NULL DEFAULT 0
  )`);
  for (const s of [
    'CREATE INDEX IF NOT EXISTS action_geo_ent ON action_geo(entity, entity_id)',
    'CREATE INDEX IF NOT EXISTS action_geo_user ON action_geo(user_id, at DESC)',
    'CREATE INDEX IF NOT EXISTS action_geo_rid ON action_geo(request_id)',
  ]) { try { D.db.exec(s); } catch (e) {} }
  ready = true;
}

function parseHeader(req) {
  let h = '';
  try { h = String((req && req.headers && req.headers['x-geo']) || '').replace(/\s+/g, ''); } catch (e) { h = ''; }
  if (!h) return { status: 'skipped' };
  if (h.length > 120) return { status: 'invalid', why: 'too_long' };
  const parts = h.split(',');
  if (parts.length !== 4) return { status: 'invalid', why: 'parts' };
  const lat = Number(parts[0]), lng = Number(parts[1]), acc = Number(parts[2]), ts = Number(parts[3]);
  if (!isFinite(lat) || lat < -90 || lat > 90) return { status: 'invalid', why: 'lat' };
  if (!isFinite(lng) || lng < -180 || lng > 180) return { status: 'invalid', why: 'lng' };
  if (!isFinite(acc) || acc < 0 || acc > 100000) return { status: 'invalid', why: 'acc' };
  if (!isFinite(ts) || ts < 1e12 || ts > 4e12) return { status: 'invalid', why: 'ts' };
  return { status: 'recorded', lat: Math.round(lat * 1e7) / 1e7, lng: Math.round(lng * 1e7) / 1e7, acc: Math.round(acc * 10) / 10, ts: Math.round(ts) };
}

const current = () => { try { return ctx.getStore() || null; } catch (e) { return null; } };

function record(o) {
  ensure();
  const g = o.geo || {};
  const skew = g.ts ? (Date.now() - g.ts) : null;
  try {
    D.db.prepare(`INSERT INTO action_geo(at,request_id,user_id,username,role,entity,entity_id,action,lat,lng,acc,ts_ms,ts_skew_ms,ip,ua,is_test)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      D.now(), o.request_id || null, o.user_id != null ? o.user_id : null, o.username || null, o.role || null,
      o.entity || null, o.entity_id != null ? String(o.entity_id) : null, o.action || null,
      g.lat, g.lng, g.acc, g.ts || null, skew, o.ip || null, String(o.ua || '').slice(0, 200) || null,
      require('./db').isTestVal(o.is_test) ? 1 : 0);   // IS-TEST-TRUTHINESS: is_test نص
    return { ok: true, skew };
  } catch (e) { return { ok: false, err: String((e && e.message) || e) }; }
}

module.exports = { ctx, ensure, parseHeader, current, record };
