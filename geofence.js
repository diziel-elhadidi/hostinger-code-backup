'use strict';
/* ================= GEOFENCE-ENTRY-EXIT-ALERT — تنبيه دخول وخروج العربية من منطقة (٣٠ ديسمبر ٢٠٢٦) =================
 * البند (٢٧٨٨): لما العربية تدخل منطقة (ميناء · مصنع · محطة · مخزن) أو تخرج منها، النظام يعرف ويبلّغ —
 * من غير ما حد يبص على الخريطة كل شوية.
 *  ١) المناطق بمركز ونصف قطر: جدول `geofence_zones` (اسم عربي وإنجليزي · lat · lng · نصف قطر بالمتر · نوع).
 *  ٢) الدخول والخروج بيتحسبوا من نقاط التتبع الموجودة (`track_points`) — **قراءة بس**، مفيش جدول تتبع جديد.
 *  ٣) ضد الرفرفة: الدخول عند نصف القطر، والخروج عند نصف القطر × ١٫١ (hysteresis)،
 *     وممكن نشترط إن العربية تفضل جوه/بره مدة (`min_dwell_seconds`) قبل ما الحدث يتسجل.
 *  ٤) كل حدث بيتسجل في `geofence_events` بوقت النقطة والإحداثيات والمسافة — وإعادة المسح ما بتكررش الحدث.
 *  ٥) التنبيه بيتجمّع في رسالة واحدة لكل مسح (مش رسالة لكل حدث) — على أدوار التشغيل والإدارة.
 * ⚠ مفيش أي كتابة على النقلة أو الحساب: الموديول بيكتب مناطقه وأحداثه هو بس.
 */
const LABELS = {
  kinds: {
    ENTRY: { ar: 'دخول', en: 'Entry' },
    EXIT: { ar: 'خروج', en: 'Exit' },
  },
  zone_kinds: {
    PORT: { ar: 'ميناء', en: 'Port' },
    FACTORY: { ar: 'مصنع', en: 'Factory' },
    STATION: { ar: 'محطة', en: 'Station' },
    WAREHOUSE: { ar: 'مخزن', en: 'Warehouse' },
    OTHER: { ar: 'أخرى', en: 'Other' },
  },
  errors: {
    BAD_COORDS: { ar: 'إحداثيات غير صحيحة', en: 'Invalid coordinates' },
    NO_ZONES: { ar: 'مفيش مناطق معرّفة — ضيف منطقة الأول', en: 'No zones defined - add a zone first' },
    BAD_OPERATION: { ar: 'اكتب كود النقلة', en: 'Operation code is required' },
    NO_POINTS: { ar: 'مفيش نقاط تتبع للنقلة دي', en: 'No tracking points for this operation' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r1 = (n) => Math.round(n * 10) / 10;

// المسافة بالمتر بين نقطتين (هافرساين) — نصف قطر الأرض ٦٣٧١٠٠٨ م
function distanceMeters(aLat, aLng, bLat, bLng) {
  const R = 6371008;
  const toRad = (x) => (Number(x) * Math.PI) / 180;
  const dLat = toRad(bLat) - toRad(aLat);
  const dLng = toRad(bLng) - toRad(aLng);
  const s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

// أقرب منطقة للنقطة — لو النقطة جوه أكتر من منطقة، الأقرب نسبةً لنصف قطرها بتفوز
function zoneAt(point, zones) {
  const p = point || {};
  const lat = num(p.lat, null), lng = num(p.lng != null ? p.lng : p.lon, null);
  if (lat == null || lng == null) return null;
  let best = null;
  for (const z of (Array.isArray(zones) ? zones : [])) {
    const radius = Math.max(1, num(z.radius_m, 150));
    const d = distanceMeters(lat, lng, num(z.lat, 0), num(z.lng, 0));
    if (d > radius) continue;
    const score = d / radius;
    if (!best || score < best.score) best = { zone: z, distance_m: r1(d), score };
  }
  return best ? { code: String(best.zone.code || best.zone.id || ''), name_ar: best.zone.name_ar || '', name_en: best.zone.name_en || '', distance_m: best.distance_m } : null;
}

// قلب الكشف: نقاط مرتبة بالوقت → أحداث دخول/خروج مع hysteresis وتبريد ضد الرفرفة
function detectCrossings(points, zones, opts) {
  const o = opts || {};
  const buffer = Math.max(1, num(o.buffer, 1.1));
  const minDwell = Math.max(0, num(o.min_dwell_seconds, 0));
  const pts = (Array.isArray(points) ? points : [])
    .map((p) => ({ lat: num(p.lat, null), lng: num(p.lng != null ? p.lng : p.lon, null), ts: num(p.ts, null) }))
    .filter((p) => p.lat != null && p.lng != null && p.ts != null)
    .sort((a, b) => a.ts - b.ts);
  const zonesList = (Array.isArray(zones) ? zones : []).map((z) => Object.assign({}, z, { radius_m: Math.max(1, num(z.radius_m, 150)) }));
  const state = new Map();   // code → { inside, since }
  const events = [];
  const push = (z, kind, p, d) => events.push({
    zone: String(z.code || z.id || ''), zone_ar: z.name_ar || '', zone_en: z.name_en || '',
    kind, kind_ar: LABELS.kinds[kind].ar, kind_en: LABELS.kinds[kind].en,
    at: new Date(p.ts * 1000).toISOString(), ts: p.ts, lat: p.lat, lng: p.lng, distance_m: r1(d),
  });

  for (const p of pts) {
    for (const z of zonesList) {
      const code = String(z.code || z.id || '');
      const d = distanceMeters(p.lat, p.lng, num(z.lat, 0), num(z.lng, 0));
      const st = state.get(code) || { inside: false, since: null, at: null };
      const insideNow = st.inside ? d <= z.radius_m * buffer : d <= z.radius_m;   // hysteresis
      if (insideNow !== st.inside) {
        if (st.since == null) { st.since = p.ts; st.at = p; }   // أول نقطة على الحالة الجديدة
        const held = p.ts - st.since;
        if (held >= minDwell) {                       // فضل على الحالة الجديدة المدة المطلوبة
          const atPoint = st.at || p;
          st.inside = insideNow;
          st.since = null; st.at = null;
          // الحدث بيتسجل بوقت ومكان **لحظة الدخول/الخروج** نفسها، مش لحظة التأكيد
          push(z, insideNow ? 'ENTRY' : 'EXIT', atPoint, d);
        }
      } else {
        st.since = null; st.at = null;                // رجع لحالته → نلغي الترشيح
      }
      state.set(code, st);
    }
  }
  events.sort((a, b) => a.ts - b.ts || a.zone.localeCompare(b.zone));
  const perZone = {};
  for (const e of events) perZone[e.zone] = (perZone[e.zone] || 0) + 1;
  return {
    points: pts.length, zones: zonesList.length, events,
    counts: { events: events.length, entry: events.filter((e) => e.kind === 'ENTRY').length, exit: events.filter((e) => e.kind === 'EXIT').length, per_zone: perZone },
  };
}

// ---------- جزء القاعدة ----------
let D = null;
const db = () => (D || (D = require('./db')));
const ADMIN_ROLES = ['admin', 'executive', 'ops_mgr'];
const VIEW_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data'];
const canEdit = (u) => !!u && ADMIN_ROLES.indexOf(String(u.role || '')) >= 0;
const canView = (u) => !!u && VIEW_ROLES.indexOf(String(u.role || '')) >= 0;

let ready = false;
function ensure() {
  if (ready) return;
  db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS geofence_zones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, name_ar TEXT, name_en TEXT, kind TEXT,
    lat REAL NOT NULL, lng REAL NOT NULL, radius_m REAL NOT NULL DEFAULT 150,
    active INTEGER NOT NULL DEFAULT 1, note TEXT, created_at TEXT, created_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS geofence_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL, zone TEXT NOT NULL, kind TEXT NOT NULL,
    at TEXT, ts INTEGER, lat REAL, lng REAL, distance_m REAL,
    created_at TEXT, alerted INTEGER NOT NULL DEFAULT 0, UNIQUE(operation, zone, kind, ts))`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS geofence_events_op ON geofence_events(operation, ts)'); } catch (e) { console.error('geofence index: ' + (e && e.message)); }
  ready = true;
}

function zones() {
  return D.db.prepare('SELECT * FROM geofence_zones WHERE active=1 ORDER BY code').all();
}

function pointsOf(operation, fromTs, toTs) {
  const op = String(operation || '').trim().toUpperCase();
  let sql = 'SELECT lat, lng, ts FROM track_points WHERE operation=?';
  const args = [op];
  if (fromTs != null && Number.isFinite(Number(fromTs))) { sql += ' AND ts >= ?'; args.push(Number(fromTs)); }
  if (toTs != null && Number.isFinite(Number(toTs))) { sql += ' AND ts <= ?'; args.push(Number(toTs)); }
  sql += ' ORDER BY ts';
  return D.db.prepare(sql).all(...args);
}

function saveEvents(operation, events) {
  const at = new Date().toISOString();
  let saved = 0;
  const ids = [];
  for (const e of events) {
    const r = D.db.prepare('INSERT OR IGNORE INTO geofence_events (operation, zone, kind, at, ts, lat, lng, distance_m, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(operation, e.zone, e.kind, e.at, e.ts, e.lat, e.lng, e.distance_m, at);
    if (r && r.changes) { saved++; if (r.lastInsertRowid != null) ids.push(Number(r.lastInsertRowid)); }
  }
  return { saved, ids };
}

// تنبيه واحد لكل مسح فيه أحداث جديدة — مش رسالة لكل حدث
function alertOnce(operation, events, u) {
  if (!events.length) return 0;
  let NT = null;
  try { NT = require('./notify'); } catch (e) { NT = null; }
  if (!NT || typeof NT.safe !== 'function' || typeof NT.notify !== 'function') return 0;
  const lines = events.slice(0, 6).map((e) => (e.kind === 'ENTRY' ? 'دخول ' : 'خروج ') + (e.zone_ar || e.zone));
  const more = events.length > 6 ? ' (+' + (events.length - 6) + ')' : '';
  const last = events[events.length - 1];
  try {
    NT.safe(() => NT.notify(NT.staff(['operations', 'admin', 'executive']), {
      title: 'مناطق: ' + (last.kind_ar || last.kind) + ' ' + (last.zone_ar || last.zone),
      body: 'النقلة ' + operation + ': ' + lines.join(' · ') + more,
      url: '/staff/#/operations/' + operation,
      tag: 'geo-' + operation + '-' + last.ts,
      type: 'trip',
    }));
    D.db.prepare('UPDATE geofence_events SET alerted=1 WHERE operation=? AND alerted=0').run(operation);
    return 1;
  } catch (e) { console.error('geofence alert: ' + (e && e.message)); return 0; }
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'geofence') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (!canView(u)) throw forbid('مناطق التنبيه للتشغيل أو المتابعة أو الإدارة');

  if (p[1] === 'zones' && method === 'GET') {
    return send(res, 200, {
      can_edit: canEdit(u),
      kinds: Object.keys(LABELS.zone_kinds).map((k) => ({ code: k, ar: LABELS.zone_kinds[k].ar, en: LABELS.zone_kinds[k].en })),
      zones: zones(),
    }), true;
  }

  if (p[1] === 'zones' && method === 'POST') {
    if (!canEdit(u)) throw forbid('إضافة أو تعديل منطقة للإدارة أو مدير التشغيل');
    const b = (await readBody(req, 20000)) || {};
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad(LABELS.errors.BAD_COORDS.ar);
    const radius = Math.max(10, Number(b.radius_m) || 150);
    const code = String(b.code || '').trim().toUpperCase() || ('Z' + Date.now().toString(36).toUpperCase());
    const kind = LABELS.zone_kinds[String(b.kind || '').toUpperCase()] ? String(b.kind).toUpperCase() : 'OTHER';
    D.db.prepare(`INSERT INTO geofence_zones (code, name_ar, name_en, kind, lat, lng, radius_m, active, note, created_at, created_by)
      VALUES (?,?,?,?,?,?,?,1,?,?,?)
      ON CONFLICT(code) DO UPDATE SET name_ar=excluded.name_ar, name_en=excluded.name_en, kind=excluded.kind, lat=excluded.lat, lng=excluded.lng, radius_m=excluded.radius_m, note=excluded.note`)
      .run(code, String(b.name_ar || '').trim(), String(b.name_en || '').trim(), kind, lat, lng, radius, String(b.note || ''), new Date().toISOString(), u.username || '');
    D.audit(u.username, 'geofence_zone_save', 'geofence_zones', code, { lat, lng, radius });
    return send(res, 200, { ok: true, code, radius_m: radius, kind }), true;
  }

  // فحص نقلة: يقرا نقاطها ويكشف الدخول/الخروج ويسجلهم ويبلّغ
  if (p[1] === 'scan' && method === 'POST') {
    const b = (await readBody(req, 20000)) || {};
    const op = String(b.operation || '').trim().toUpperCase();
    if (!op) throw bad(LABELS.errors.BAD_OPERATION.ar);
    const zs = zones();
    if (!zs.length) throw bad(LABELS.errors.NO_ZONES.ar);
    const pts = pointsOf(op, b.from_ts, b.to_ts);
    if (!pts.length) throw bad(LABELS.errors.NO_POINTS.ar);
    const result = detectCrossings(pts, zs, { buffer: b.buffer, min_dwell_seconds: b.min_dwell_seconds });
    const out = saveEvents(op, result.events);
    if (out.saved) {
      D.audit(u.username, 'geofence_scan', 'operations', op, { events: result.events.length, saved: out.saved });
      alertOnce(op, result.events, u);
    }
    return send(res, 200, Object.assign({ operation: op, saved: out.saved }, result)), true;
  }

  if (p[1] === 'events' && method === 'GET' && p[2]) {
    const op = String(p[2]).toUpperCase();
    const rows = D.db.prepare('SELECT * FROM geofence_events WHERE operation=? ORDER BY ts DESC LIMIT 200').all(op);
    return send(res, 200, { operation: op, count: rows.length, rows }), true;
  }

  // فين النقطة دي؟ (بترجع أقرب منطقة جوه نصف قطرها)
  if (p[1] === 'where' && method === 'GET') {
    const url = new URL('http://x' + String(req.url || ''));
    const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw bad(LABELS.errors.BAD_COORDS.ar);
    return send(res, 200, { lat, lng, zone: zoneAt({ lat, lng }, zones()) }), true;
  }

  return false;
}

module.exports = { LABELS, distanceMeters, zoneAt, detectCrossings, zones, pointsOf, saveEvents, alertOnce, ensure, route, canEdit, canView };
