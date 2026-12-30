'use strict';
/* ================= UJ-NEW-20 — المسار المخطط والفعلي (٣٠ ديسمبر ٢٠٢٦) =================
 * البند (٢٧٩٢): النقلة ليها مسار مخطط (من مكان التحميل → وقفات → مكان التنزيل)، والعربية بتمشي مسار فعلي.
 * النظام بيقارن الاتنين: وصل الوقفة ولا لأ · امتى · المسافة الفعلية قد المخططة · وفين خرج عن المسار.
 *  ١) المخطط من بيانات موجودة: `operations.from_place_id` و`to_place_id` و`stops`، والإحداثيات من `places`.
 *  ٢) الفعلي من `track_points` — **قراءة بس**. الموديول ده **ما بيكتبش أي حاجة** على أي جدول.
 *  ٣) كل وقفة بيتحسب لها: أقرب نقطة وصلتها · وقت الوصول · مسافة أقرب نقطة · وصل/فات.
 *  ٤) الانحراف: مسافة كل نقطة فعلية عن خط المسار المخطط — أقصى انحراف، المتوسط، وعدد النقاط بره السُمك.
 * ⚠ صفر كتابة: مفيش جدول جديد، ومفيش تعديل على النقلة.
 */
const LABELS = {
  roles: {
    FROM: { ar: 'تحميل', en: 'Pickup' },
    STOP: { ar: 'وقفة', en: 'Stop' },
    TO: { ar: 'تنزيل', en: 'Delivery' },
  },
  states: {
    HIT: { ar: 'وصل', en: 'Reached' },
    MISSED: { ar: 'ما وصلش', en: 'Not reached' },
    NO_COORDS: { ar: 'مكان من غير إحداثيات', en: 'Place has no coordinates' },
  },
  errors: {
    NO_OPERATION: { ar: 'النقلة غير موجودة', en: 'Operation not found' },
    NO_PLAN: { ar: 'النقلة ملهاش مسار مخطط (مكان تحميل وتنزيل)', en: 'Operation has no planned route' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
// زي num بس بيعتبر null/فاضي "مش موجود" (Number(null) = 0 وده مش اللي عايزينه)
const nn = (v, d) => (v == null || v === '' ? d : (Number.isFinite(Number(v)) ? Number(v) : d));
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;

function distanceMeters(aLat, aLng, bLat, bLng) {
  const R = 6371008;
  const toRad = (x) => (Number(x) * Math.PI) / 180;
  const dLat = toRad(bLat) - toRad(aLat);
  const dLng = toRad(bLng) - toRad(aLng);
  const s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

// مسافة نقطة عن قطعة مستقيمة (بمتر) — إسقاط مستوٍ محلي حول النقطة، دقيق للمسافات القصيرة
function pointToSegmentMeters(p, a, b) {
  const lat0 = (Number(p.lat) + Number(a.lat) + Number(b.lat)) / 3;
  const mPerDegLat = 111132.92 - 559.82 * Math.cos(2 * (lat0 * Math.PI) / 180);
  const mPerDegLng = 111412.84 * Math.cos((lat0 * Math.PI) / 180) - 93.5 * Math.cos(3 * (lat0 * Math.PI) / 180);
  const x = (lng) => Number(lng) * mPerDegLng;
  const y = (lat) => Number(lat) * mPerDegLat;
  const px = x(p.lng), py = y(p.lat), ax = x(a.lng), ay = y(a.lat), bx = x(b.lng), by = y(b.lat);
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

// قراءة `operations.stops` — JSON بأكواد أو بكائنات، وأي شكل تاني يتجاهل
function parseStops(raw) {
  if (raw == null || raw === '') return [];
  let v = raw;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch (e) { return []; }
  }
  if (!Array.isArray(v)) return [];
  return v.map((s) => {
    if (s == null) return null;
    if (typeof s === 'string') return { code: s.trim().toUpperCase() };
    if (typeof s === 'object') {
      const code = String(s.code || s.place || s.id || '').trim().toUpperCase();
      const lat = num(s.lat, null), lng = num(s.lng != null ? s.lng : s.lon, null);
      return { code: code || null, lat, lng, name: s.name || '' };
    }
    return null;
  }).filter(Boolean);
}

// المسار المخطط: تحميل → وقفات بالترتيب → تنزيل، بإحداثيات من places
function buildPlanned(op, placeByCode, stopsParsed) {
  const rows = [];
  const push = (kind, code, extra) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return;
    const pl = placeByCode[c] || null;
    rows.push(Object.assign({
      seq: rows.length + 1, kind, kind_ar: LABELS.roles[kind].ar, kind_en: LABELS.roles[kind].en,
      code: c, name: pl ? (pl.name || '') : '', name_en: pl ? (pl.name_en || '') : '',
      lat: pl ? num(pl.lat, null) : null, lng: pl ? num(pl.lng, null) : null,
      has_coords: !!(pl && num(pl.lat, null) != null && num(pl.lng, null) != null),
    }, extra || {}));
  };
  push('FROM', op && op.from_place_id);
  for (const s of (stopsParsed || [])) {
    if (s.code) push('STOP', s.code);
    else rows.push({ seq: rows.length + 1, kind: 'STOP', kind_ar: LABELS.roles.STOP.ar, kind_en: LABELS.roles.STOP.en, code: null, name: s.name || '', name_en: '', lat: s.lat, lng: s.lng, has_coords: s.lat != null && s.lng != null });
  }
  push('TO', op && op.to_place_id);
  return rows;
}

// ملخص المسار الفعلي من النقاط
function pathSummary(points) {
  const pts = (Array.isArray(points) ? points : [])
    .map((p) => ({ lat: num(p.lat, null), lng: num(p.lng != null ? p.lng : p.lon, null), ts: num(p.ts, null) }))
    .filter((p) => p.lat != null && p.lng != null)
    .sort((a, b) => num(a.ts, 0) - num(b.ts, 0));
  let meters = 0;
  for (let i = 1; i < pts.length; i++) meters += distanceMeters(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng);
  const tsList = pts.map((p) => p.ts).filter((t) => t != null);
  return {
    points: pts.length,
    km: r2(meters / 1000),
    first_ts: tsList.length ? Math.min(...tsList) : null,
    last_ts: tsList.length ? Math.max(...tsList) : null,
    hours: tsList.length > 1 ? r2((Math.max(...tsList) - Math.min(...tsList)) / 3600) : 0,
    path: pts,
  };
}

// وصل الوقفة ولا لأ: أول نقطة جوه النصف قطر
const asPath = (v) => (Array.isArray(v) ? v : ((v && Array.isArray(v.path)) ? v.path : []));

function arrivals(path, waypoints, radiusM) {
  const radius = Math.max(30, nn(radiusM, 500));
  const pts = asPath(path);
  return (waypoints || []).map((w) => {
    if (!w.has_coords) return Object.assign({}, w, { state: 'NO_COORDS', state_ar: LABELS.states.NO_COORDS.ar, state_en: LABELS.states.NO_COORDS.en, arrived_ts: null, nearest_m: null });
    let best = null;
    for (const p of pts) {
      const d = distanceMeters(p.lat, p.lng, w.lat, w.lng);
      if (!best || d < best.d) best = { d, p };
    }
    const hit = best && best.d <= radius;
    return Object.assign({}, w, {
      state: hit ? 'HIT' : 'MISSED',
      state_ar: hit ? LABELS.states.HIT.ar : LABELS.states.MISSED.ar,
      state_en: hit ? LABELS.states.HIT.en : LABELS.states.MISSED.en,
      arrived_ts: hit ? best.p.ts : null,
      arrived_at: hit && best.p.ts != null ? new Date(best.p.ts * 1000).toISOString() : null,
      nearest_m: best ? r1(best.d) : null,
      radius_m: radius,
    });
  });
}

// الانحراف عن المسار المخطط: مسافة كل نقطة فعلية عن أقرب قطعة في الخط المخطط
function deviation(path, waypoints, opts) {
  const o = opts || {};
  const tolerance = Math.max(50, nn(o.tolerance_m, 2000));
  const pts = asPath(path);
  const legs = [];
  const wp = (waypoints || []).filter((w) => w.has_coords);
  for (let i = 1; i < wp.length; i++) legs.push([wp[i - 1], wp[i]]);
  if (!legs.length) return { points: 0, max_m: null, avg_m: null, over_tolerance: 0, tolerance_m: tolerance, worst_at: null, legs: 0 };
  let max = 0, sum = 0, over = 0, worst = null;
  for (const p of pts) {
    let best = Infinity;
    for (const [a, b] of legs) best = Math.min(best, pointToSegmentMeters(p, a, b));
    sum += best;
    if (best > max) { max = best; worst = p; }
    if (best > tolerance) over++;
  }
  return {
    points: pts.length, max_m: r1(max), avg_m: r1(sum / Math.max(1, pts.length)),
    over_tolerance: over, tolerance_m: tolerance, legs: legs.length,
    worst_at: worst && worst.ts != null ? new Date(worst.ts * 1000).toISOString() : null,
  };
}

// المقارنة الكاملة
function compare(op, planned, path, opts) {
  const o = opts || {};
  const pth = Array.isArray(path) ? pathSummary(path) : (path || pathSummary([]));
  const wps = arrivals(pth, planned, o.radius_m);
  const dev = deviation(pth, planned, o);
  let plannedMeters = 0;
  const geo = planned.filter((w) => w.has_coords);
  for (let i = 1; i < geo.length; i++) plannedMeters += distanceMeters(geo[i - 1].lat, geo[i - 1].lng, geo[i].lat, geo[i].lng);
  const plannedKm = r2(plannedMeters / 1000);
  const declaredKm = op && op.distance_km != null ? nn(op.distance_km, null) : null;
  const hit = wps.filter((w) => w.state === 'HIT').length;
  const missed = wps.filter((w) => w.state === 'MISSED').length;
  return {
    planned_km: plannedKm,
    declared_km: declaredKm,
    actual_km: pth.km,
    delta_km: r2(pth.km - plannedKm),
    waypoints: wps,
    coverage_pct: wps.length ? r2((hit / wps.length) * 100) : 0,
    hit, missed,
    deviation: dev,
    actual: { points: pth.points, first_ts: pth.first_ts, last_ts: pth.last_ts, hours: pth.hours },
    verdict: !pth.points ? 'NO_POINTS' : (missed > 0 ? 'WAYPOINT_MISSED' : (dev.over_tolerance > 0 ? 'OFF_ROUTE' : 'ON_PLAN')),
  };
}

// ---------- جزء القاعدة (قراءة بس) ----------
let D = null;
const db = () => (D || (D = require('./db')));
const VIEW_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data', 'sales', 'driver'];
const canView = (u) => !!u && VIEW_ROLES.indexOf(String(u.role || '')) >= 0;

function getOperation(code) {
  const d = db();
  return d.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '').trim().toUpperCase()) || null;
}
function placesByCode() {
  const d = db();
  const out = {};
  for (const p of d.db.prepare('SELECT code, name, name_en, lat, lng FROM places').all()) out[String(p.code || '').toUpperCase()] = p;
  return out;
}
function pointsOf(operation) {
  const d = db();
  return d.db.prepare('SELECT lat, lng, ts FROM track_points WHERE operation=? ORDER BY ts').all(String(operation || '').toUpperCase());
}
function plannedOf(op, placeByCode) {
  return buildPlanned(op, placeByCode || placesByCode(), parseStops(op && op.stops));
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'routeplan') return false;
  db();
  if (!u) throw forbid('سجّل الدخول');
  if (!canView(u)) throw forbid('المسار المخطط والفعلي للتشغيل والسواق والإدارة');
  const code = String(p[1] || '').trim().toUpperCase();
  if (!code) throw bad('اكتب كود النقلة');
  const op = getOperation(code);
  if (!op) throw nf(LABELS.errors.NO_OPERATION.ar);
  if (u.role === 'driver') {
    const mine = String(u.driver || '').trim().toUpperCase();
    if (!mine || String(op.driver || '').trim().toUpperCase() !== mine) throw forbid('النقلة دي مش عليك');
  }
  const places = placesByCode();
  const planned = plannedOf(op, places);
  if (!planned.length) throw bad(LABELS.errors.NO_PLAN.ar);

  if (method === 'GET' && (p[2] === undefined || p[2] === '')) {
    const path = pathSummary(pointsOf(code));
    const out = compare(op, planned, path, { radius_m: null, tolerance_m: null });
    return send(res, 200, { operation: code, driver: op.driver || null, truck: op.truck || null, status: op.status || null, planned, compare: out }), true;
  }

  if (method === 'GET' && p[2] === 'waypoints') {
    const path = pathSummary(pointsOf(code));
    return send(res, 200, { operation: code, count: planned.length, waypoints: arrivals(path.path, planned, null) }), true;
  }

  return false;
}

module.exports = { LABELS, distanceMeters, pointToSegmentMeters, parseStops, buildPlanned, pathSummary, arrivals, deviation, compare, plannedOf, pointsOf, getOperation, placesByCode, ensure: () => {}, route, canView };
