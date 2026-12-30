'use strict';
// offlinemaps.js — UJ-NEW-23: حزم الخرائط أوفلاين (٣٠ ديسمبر ٢٠٢٦)
// الشاشة في public/app.js بتقرا من هنا: حزمة النقلة (نقاط · إطار · بلاطات · حجم · إصدار)
// عشان السواق يفحص الحزمة قبل ما يتحرك، ويعرف بالظبط إيه الناقص لو مش جاهزة.
// قراءة فقط: مفيش أي كتابة على أي جدول من الموديول ده.
const crypto = require('node:crypto');
const D = require('./db');

const READ = ['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data', 'driver'];
const MAX_TILES = 4000;          // سقف حماية: حزمة أكبر من كده بتتطلب تضييق النطاق مش بتتحمّل صامتة
const BYTES_PER_TILE = 15000;    // متوسط تقديري لبلاطة واحدة (زوم ١٤-١٦)
const PAD = 0.02;                // هامش الإطار حوالين النقاط (درجات)

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }

// رابط البلاطات: لازم http/https وفيه {z}{x}{y} — أي حاجة تانية رفض صريح مش تحميل صامت
function tileSource() {
  const S = settings();
  const url = String(S.tile_url || '').trim();
  if (!url) { const e = new Error('مفيش مصدر بلاطات مضبوط (settings.tile_url) — الحزمة مش هتتحمّل.'); e.kind = 'bad'; throw e; }
  if (!/^https?:\/\//i.test(url)) { const e = new Error('رابط البلاطات مش صالح: لازم يبدأ بـhttp أو https — «' + url.slice(0, 60) + '»'); e.kind = 'bad'; throw e; }
  if (!/\{z\}/.test(url) || !/\{x\}/.test(url) || !/\{y\}/.test(url)) { const e = new Error('رابط البلاطات ناقص {z}/{x}/{y} — مفيش بلاطات تتحسب من غيره.'); e.kind = 'bad'; throw e; }
  const zmax = Math.max(1, Math.min(19, Number(S.tile_max_zoom) || 16));
  const zmin = Math.max(0, Math.min(zmax, Number(S.tile_min_zoom) || Math.max(10, zmax - 4)));
  return { url, zmin, zmax };
}

function opRow(code) {
  const c = String(code || '').trim();
  if (!c) return null;
  try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(c.toUpperCase()) || D.db.prepare('SELECT * FROM operations WHERE code=?').get(c) || null; } catch (e) { return null; }
}

function placeRow(code) {
  try { return D.db.prepare('SELECT * FROM places WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}

function stopsOf(op) {
  let list = [];
  try { list = JSON.parse(String(op.stops || '[]')); } catch (e) { list = []; }
  return Array.isArray(list) ? list : [];
}

// نقاط النقلة بالترتيب: من → المحطات → إلى
function waypointsOf(op) {
  const codes = [op.from_place_id].concat(stopsOf(op).map((s) => (typeof s === 'string' ? s : (s && (s.place || s.code)))).filter(Boolean)).concat([op.to_place_id]);
  const out = [];
  codes.forEach((c, i) => {
    if (!c) return;
    const p = placeRow(c);
    const lat = p && p.lat != null ? Number(p.lat) : null;
    const lng = p && p.lng != null ? Number(p.lng) : null;
    out.push({ seq: i + 1, code: String(c), name: (p && p.name) || '', name_en: (p && p.name_en) || '', lat: Number.isFinite(lat) ? lat : null, lng: Number.isFinite(lng) ? lng : null });
  });
  return out;
}

function bboxOf(points) {
  const pts = points.filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lng));
  if (!pts.length) return null;
  const lats = pts.map((w) => w.lat), lngs = pts.map((w) => w.lng);
  return {
    min_lat: Math.max(-85, Math.min(...lats) - PAD), max_lat: Math.min(85, Math.max(...lats) + PAD),
    min_lng: Math.max(-180, Math.min(...lngs) - PAD), max_lng: Math.min(180, Math.max(...lngs) + PAD),
  };
}

function tileXY(lat, lng, z) {
  const n = Math.pow(2, z);
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x: Math.max(0, Math.min(n - 1, x)), y: Math.max(0, Math.min(n - 1, y)) };
}

// عدد البلاطات اللي الإطار بيغطيها في زوم واحد
function tilesAt(bb, z) {
  if (!bb) return 0;
  const a = tileXY(bb.max_lat, bb.min_lng, z);
  const b = tileXY(bb.min_lat, bb.max_lng, z);
  return (Math.abs(b.x - a.x) + 1) * (Math.abs(b.y - a.y) + 1);
}

function countTiles(bb, zmin, zmax) {
  let total = 0;
  for (let z = zmin; z <= zmax; z++) total += tilesAt(bb, z);
  return total;
}

// أعمق زوم بيدخل في سقف الحزمة: بنبني من الأقل تفصيلًا لفوق ونقف عند أول مستوى يعدّي السقف
function fitZooms(bb, zmin, zmax) {
  if (!bb) return { tiles: 0, zoom_min: zmin, zoom_max: zmax };
  let tiles = 0, top = zmin - 1;
  for (let z = zmin; z <= zmax; z++) {
    const c = tilesAt(bb, z);
    if (tiles + c > MAX_TILES) break;
    tiles += c; top = z;
  }
  return { tiles, zoom_min: zmin, zoom_max: top >= zmin ? top : zmin, capped: top < zmax };
}

function packOf(code) {
  const op = opRow(code);
  if (!op) { const e = new Error('النقلة «' + String(code || '') + '» مش موجودة'); e.kind = 'nf'; throw e; }
  const src = tileSource();
  const waypoints = waypointsOf(op);
  const missing = waypoints.filter((w) => !Number.isFinite(w.lat) || !Number.isFinite(w.lng)).map((w) => ({ code: w.code, name: w.name }));
  const bbox = bboxOf(waypoints);
  const fit = fitZooms(bbox, src.zmin, src.zmax);
  const tiles = fit.tiles;
  const plan = {
    zoom_min: fit.zoom_min, zoom_max: fit.zoom_max, requested_zoom_max: src.zmax, capped: !!fit.capped,
    tiles, bytes_estimate: tiles * BYTES_PER_TILE,
    provider: String(src.url).replace(/^https?:\/\//i, '').split('/')[0], limit: MAX_TILES,
  };
  const version = crypto.createHash('sha1')
    .update([String(op.code), String(op.from_place_id || ''), String(op.to_place_id || ''), String(op.stops || ''), src.url, src.zmin, src.zmax].join('|'))
    .digest('hex').slice(0, 12);
  const tile_error = missing.length ? 'نقاط من غير إحداثيات: ' + missing.map((m) => m.name || m.code).join('، ')
    : (!bbox ? 'مفيش نقطة واحدة بإحداثيات — مفيش إطار يتحسب' : null);
  return {
    operation: String(op.code), status: op.status || null, driver: op.driver || null, truck: op.truck || null,
    distance_km: op.distance_km != null ? Number(op.distance_km) : null,
    waypoints, missing_coords: missing, bbox, plan, version,
    offline_ready: !!(bbox && tiles > 0 && tiles <= MAX_TILES && !missing.length),
    tile_error: tile_error || undefined,
  };
}

function guard(u) {
  if (!u) { const e = new Error('محتاج تسجيل دخول'); e.kind = 'forbid'; throw e; }
  if (!READ.includes(String(u.role || ''))) { const e = new Error('حزم الخرائط للتشغيل والقيادة والبيانات'); e.kind = 'forbid'; throw e; }
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'offlinemaps') return false;
  guard(u);
  if (method !== 'GET') { const e = new Error('حزم الخرائط قراءة فقط'); e.kind = 'forbid'; throw e; }
  const code = p[1] ? decodeURIComponent(p[1]) : '';
  if (!code || code === 'manifest') { const e = new Error('اكتب كود النقلة: /api/offlinemaps/<code>'); e.kind = 'bad'; throw e; }
  const op = opRow(code);
  if (!op) { const e = new Error('النقلة «' + code + '» مش موجودة'); e.kind = 'nf'; throw e; }
  // السواق بياخد حزمة نقلته بس — نفس قاعدة السيرفر في باقي الشاشات
  if (String(u.role) === 'driver' && String(op.driver || '') !== String(u.driver || '')) {
    const e = new Error('حزمة الخرائط لنقلاتك انت بس'); e.kind = 'forbid'; throw e;
  }
  const pack = packOf(code);
  if (p[2] === 'tiles') { send(ctx.res, 200, { operation: pack.operation, tile: { url: tileSource().url, max_zoom: pack.plan.zoom_max }, plan: pack.plan, version: pack.version }); return true; }
  send(ctx.res, 200, pack);
  return true;
}

module.exports = { route, packOf, waypointsOf, bboxOf, countTiles, fitZooms, tileSource, READ, MAX_TILES };
