'use strict';
/* ================= UJ-NEW-23 — خرائط أوفلاين للسواق (٣٠ ديسمبر ٢٠٢٦) =================
 * البند (٣٠١٣): السواق على الطريق بشبكة ضعيفة أو مقطوعة — لازم يشوف مساره وخريطته من غير إنترنت.
 * السيرفر مش بينزّل بلاطات بنفسه؛ بيقول للتطبيق **إيه اللي ينزّله بالظبط** ويحفظه:
 *  ١) حزمة المسار: نقاط التحميل والوقفات والتنزيل بإحداثياتها واسمها — من `operations` و`places` (قراءة بس).
 *  ٢) مربع التغطية (bbox) حوالين المسار بهامش بالأمتار.
 *  ٣) قايمة البلاطات المطلوبة لكل مستوى تكبير (z/x/y) من مزود الخرائط.
 *     المزود **الافتراضي OpenStreetMap** ومعرّف في مكان واحد في النظام (`meta.js` → DEFAULT_SETTINGS)،
 *     وبيتغيّر من الإعدادات (`tile_url` · `tile_attribution` · `tile_max_zoom`). الكود هنا بياخد الإعداد،
 *     ولو مش موجود بياخد نفس الافتراضي بتاع النظام — مفيش مزود تالت مكتوب هنا.
 *  ٤) بصمة إصدار (etag) على الحزمة: لو المسار أو الأماكن أو إعدادات الخريطة اتغيّرت، البصمة تتغيّر والتطبيق يعيد التنزيل.
 * ⚠ صفر كتابة: مفيش جدول جديد، ومفيش تعديل على أي صف. الموديول بيقرا ويحسب بس.
 */
const crypto = require('node:crypto');

const LABELS = {
  roles: {
    FROM: { ar: 'تحميل', en: 'Pickup' },
    STOP: { ar: 'وقفة', en: 'Stop' },
    TO: { ar: 'تنزيل', en: 'Delivery' },
  },
  errors: {
    MISSING_TILE_URL: { ar: 'إعداد مزود الخرائط ناقص: مفتاح {key} مش موجود لا في الإعدادات ولا في الافتراضي بتاع النظام', en: 'Map provider setting missing: tile_url is not set in settings or in the system defaults' },
    BAD_TILE_URL: { ar: 'قالب tile_url غير صحيح — لازم يبدأ بـ https:// أو http:// ويحتوي على {z} و{x} و{y}', en: 'tile_url is invalid - it must start with https:// or http:// and contain {z}, {x} and {y}' },
    NO_OPERATION: { ar: 'النقلة غير موجودة', en: 'Operation not found' },
    NO_PLAN: { ar: 'النقلة ملهاش مسار (مكان تحميل وتنزيل)', en: 'Operation has no route' },
    BAD_ZOOM: { ar: 'مستوى التكبير غير صحيح', en: 'Invalid zoom range' },
  },
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const nn = (v, d) => (v == null || v === '' ? d : (Number.isFinite(Number(v)) ? Number(v) : d));
const r5 = (n) => Math.round(n * 100000) / 100000;
const r1 = (n) => Math.round(n * 10) / 10;

// ---------- مربع التغطية ----------
function bboxOf(points, padMeters) {
  const pts = (Array.isArray(points) ? points : [])
    .map((p) => ({ lat: nn(p && p.lat, null), lng: nn(p && (p.lng != null ? p.lng : p.lon), null) }))
    .filter((p) => p.lat != null && p.lng != null);
  if (!pts.length) return null;
  const pad = Math.max(0, nn(padMeters, 1500));
  const mPerDegLat = 111320;
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length;
  const mPerDegLng = Math.max(1, 111320 * Math.cos((lat0 * Math.PI) / 180));
  const dLat = pad / mPerDegLat, dLng = pad / mPerDegLng;
  const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
  return {
    min_lat: r5(Math.max(-85, Math.min(...lats) - dLat)), max_lat: r5(Math.min(85, Math.max(...lats) + dLat)),
    min_lng: r5(Math.max(-180, Math.min(...lngs) - dLng)), max_lng: r5(Math.min(180, Math.max(...lngs) + dLng)),
    pad_m: pad, points: pts.length,
  };
}

// ---------- بلاطات (slippy map) ----------
function tileX(lng, z) { return Math.floor(((Number(lng) + 180) / 360) * Math.pow(2, z)); }
function tileY(lat, z) {
  const rad = (Math.max(-85.05112878, Math.min(85.05112878, Number(lat))) * Math.PI) / 180;
  const n = Math.log(Math.tan(rad) + 1 / Math.cos(rad));
  return Math.floor(((1 - n / Math.PI) / 2) * Math.pow(2, z));
}
function tilesForBbox(bbox, z) {
  if (!bbox) return [];
  const max = Math.pow(2, z) - 1;
  const clamp = (v) => Math.max(0, Math.min(max, v));
  const x0 = clamp(tileX(bbox.min_lng, z)), x1 = clamp(tileX(bbox.max_lng, z));
  const y0 = clamp(tileY(bbox.max_lat, z)), y1 = clamp(tileY(bbox.min_lat, z));
  const out = [];
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) out.push({ z, x, y });
  }
  return out;
}

// خطة البلاطات: من أقل تكبير لأعلى تكبير، وبسقف — لو زاد نقلّل أعلى تكبير ونقول إنها متقصوصة
function tilePlan(bbox, opts) {
  const o = opts || {};
  const maxZoom = Math.max(1, Math.min(22, nn(o.max_zoom, 14)));
  const minZoom = Math.max(0, Math.min(maxZoom, nn(o.min_zoom, 10)));
  const cap = Math.max(1, nn(o.cap, 3000));
  let hi = maxZoom;
  let tiles = [];
  let capped = false;
  for (;;) {
    tiles = [];
    for (let z = minZoom; z <= hi; z++) tiles = tiles.concat(tilesForBbox(bbox, z));
    if (tiles.length <= cap || hi <= minZoom) break;
    hi -= 1;
    capped = true;
  }
  const perZoom = {};
  for (const t of tiles) perZoom[t.z] = (perZoom[t.z] || 0) + 1;
  return { min_zoom: minZoom, max_zoom: hi, capped, cap, count: tiles.length, per_zoom: perZoom, tiles };
}

// إعدادات مزود البلاطات — من `settings`، والافتراضي مزود النظام (meta.js). الافتراضي ده ما بيتغيّرش من هنا؛ اللي بيتغيّر هو tile_url.
// القيمة الافتراضية الوحيدة هي أقصى تكبير (١٨) وبتتعرّف هنا وبس.
const TILE_DEFAULTS = { max_zoom: 18 };
// الافتراضي بتاع النظام (OSM) من `meta.js` — مش مكتوب هنا. لو meta.js مش موجود، الافتراضي الوحيد هنا هو ١٨ للتكبير.
function systemTileDefaults() {
  try { const M = require('./meta'); return (M && M.DEFAULT_SETTINGS) || {}; } catch (e) { return {}; }
}
function tileConfig(settings) {
  const s = settings || {};
  const d = systemTileDefaults();
  const raw = String(s.tile_url == null || s.tile_url === '' ? (d.tile_url || '') : s.tile_url).trim();
  if (!raw) return { ok: false, code: 'MISSING_TILE_URL', key: 'tile_url', ar: LABELS.errors.MISSING_TILE_URL.ar, en: LABELS.errors.MISSING_TILE_URL.en };
  // سكيمات مسموحة: http/https بس — javascript: و data: و file: تترفض
  if (!/^https?:\/\//i.test(raw) || !/\{z\}/.test(raw) || !/\{x\}/.test(raw) || !/\{y\}/.test(raw)) {
    return { ok: false, code: 'BAD_TILE_URL', key: 'tile_url', ar: LABELS.errors.BAD_TILE_URL.ar, en: LABELS.errors.BAD_TILE_URL.en };
  }
  const zRaw = nn(s.tile_max_zoom, null);
  const zSys = nn(d.tile_max_zoom, null);
  const zUse = zRaw != null ? zRaw : (zSys != null ? zSys : TILE_DEFAULTS.max_zoom);
  return {
    ok: true,
    url: raw,
    attribution: String(s.tile_attribution == null ? (d.tile_attribution || '') : s.tile_attribution),
    max_zoom: Math.max(1, Math.min(22, zUse)),
    max_zoom_source: zRaw != null ? 'settings' : (zSys != null ? 'system_default' : 'fallback'),
    source: (s.tile_url == null || s.tile_url === '') ? 'system_default' : 'settings',
  };
}

// بصمة الحزمة: المسار + إعدادات الخريطة + الهامش + مستويات التكبير
function packVersion(waypoints, tile, plan) {
  const sig = JSON.stringify({
    w: (waypoints || []).map((w) => [w.kind, w.code, w.lat, w.lng]),
    t: [tile.url, tile.max_zoom],
    p: plan ? [plan.min_zoom, plan.max_zoom] : null,
  });
  return crypto.createHash('sha256').update(sig, 'utf8').digest('hex').slice(0, 16);
}

// ---------- جزء القاعدة (قراءة بس) ----------
let D = null;
const db = () => (D || (D = require('./db')));
const VIEW_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data', 'driver'];
const canView = (u) => !!u && VIEW_ROLES.indexOf(String(u.role || '')) >= 0;

function getOperation(code) {
  const d = db();
  return d.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '').trim().toUpperCase()) || null;
}
function placesByCode() {
  const d = db();
  const out = {};
  for (const p of d.db.prepare('SELECT code, name, name_en, lat, lng, addr_desc FROM places').all()) out[String(p.code || '').toUpperCase()] = p;
  return out;
}
function parseStops(raw) {
  if (raw == null || raw === '') return [];
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { return []; } }
  if (!Array.isArray(v)) return [];
  return v.map((s) => (typeof s === 'string' ? { code: s.trim().toUpperCase() } : (s && typeof s === 'object' ? { code: String(s.code || s.place || '').trim().toUpperCase() || null, lat: nn(s.lat, null), lng: nn(s.lng != null ? s.lng : s.lon, null), name: s.name || '' } : null))).filter(Boolean);
}
function waypointsOf(op, placeByCode) {
  const rows = [];
  const push = (kind, code) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c) return;
    const pl = placeByCode[c] || null;
    rows.push({
      seq: rows.length + 1, kind, kind_ar: LABELS.roles[kind].ar, kind_en: LABELS.roles[kind].en,
      code: c, name: pl ? (pl.name || '') : '', name_en: pl ? (pl.name_en || '') : '',
      addr: pl ? (pl.addr_desc || '') : '',
      lat: pl ? nn(pl.lat, null) : null, lng: pl ? nn(pl.lng, null) : null,
      has_coords: !!(pl && nn(pl.lat, null) != null && nn(pl.lng, null) != null),
    });
  };
  push('FROM', op && op.from_place_id);
  for (const s of parseStops(op && op.stops)) {
    if (s.code) push('STOP', s.code);
    else rows.push({ seq: rows.length + 1, kind: 'STOP', kind_ar: LABELS.roles.STOP.ar, kind_en: LABELS.roles.STOP.en, code: null, name: s.name || '', name_en: '', addr: '', lat: s.lat, lng: s.lng, has_coords: s.lat != null && s.lng != null });
  }
  push('TO', op && op.to_place_id);
  return rows;
}

function buildPackage(op, placeByCode, settings, opts) {
  const o = opts || {};
  const wps = waypointsOf(op, placeByCode);
  const tile = tileConfig(settings);
  const bbox = bboxOf(wps.filter((w) => w.has_coords), o.pad_m);
  const plan = (bbox && tile.ok) ? tilePlan(bbox, { min_zoom: o.min_zoom, max_zoom: Math.min(nn(o.max_zoom, 14), tile.max_zoom), cap: o.cap }) : null;
  return {
    operation: String(op && op.code || '').toUpperCase(),
    driver: op && op.driver || null, truck: op && op.truck || null, status: op && op.status || null,
    waypoints: wps,
    bbox, tile, plan,
    version: packVersion(wps, tile, plan),
    offline_ready: !!(tile.ok && bbox && plan && plan.count > 0),
    tile_error: tile.ok ? null : { code: tile.code, key: tile.key, ar: tile.ar, en: tile.en },
    missing_coords: wps.filter((w) => !w.has_coords).map((w) => w.code || w.name || ('#' + w.seq)),
  };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'offlinemaps') return false;
  db();
  if (!u) throw forbid('سجّل الدخول');
  if (!canView(u)) throw forbid('خرائط أوفلاين للسواق والتشغيل والإدارة');
  const code = String(p[1] || '').trim().toUpperCase();
  if (!code || code.toLowerCase() === 'manifest') throw bad('اكتب كود النقلة في المسار: /api/offlinemaps/<كود النقلة>');
  const op = getOperation(code);
  if (!op) throw nf(LABELS.errors.NO_OPERATION.ar);
  if (u.role === 'driver') {
    const mine = String(u.driver || '').trim().toUpperCase();
    if (!mine || String(op.driver || '').trim().toUpperCase() !== mine) throw forbid('النقلة دي مش عليك');
  }
  let settings = {};
  try { settings = D.getSettings() || {}; } catch (e) { settings = {}; }
  const url = new URL('http://x' + String(req.url || ''));
  const opts = {
    pad_m: nn(url.searchParams.get('pad_m'), 1500),
    min_zoom: nn(url.searchParams.get('min_zoom'), 10),
    max_zoom: nn(url.searchParams.get('max_zoom'), 14),
    cap: nn(url.searchParams.get('cap'), 3000),
  };
  if (opts.min_zoom < 0 || opts.max_zoom > 22 || opts.min_zoom > opts.max_zoom) throw bad(LABELS.errors.BAD_ZOOM.ar);
  const pack = buildPackage(op, placesByCode(), settings, opts);
  if (!pack.waypoints.length) throw bad(LABELS.errors.NO_PLAN.ar);
  if (pack.tile_error) throw bad(String(pack.tile_error.ar).replace('{key}', pack.tile_error.key));
  if (method === 'GET' && p[2] === 'tiles') return send(res, 200, { operation: pack.operation, version: pack.version, tile: pack.tile, bbox: pack.bbox, plan: pack.plan }), true;
  if (method === 'GET' && (p[2] === undefined || p[2] === '')) return send(res, 200, pack), true;
  return false;
}

module.exports = { LABELS, TILE_DEFAULTS, bboxOf, tileX, tileY, tilesForBbox, tilePlan, tileConfig, packVersion, waypointsOf, parseStops, buildPackage, getOperation, placesByCode, ensure: () => {}, route, canView };
