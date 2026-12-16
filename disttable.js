'use strict';
// 2026-12-15 (قرار main): المسافة من place_distances الأول (المصدر الرسمي، ٦٠ ألف زوج لكل مكان)،
// وملفات OSRM على diziel.com/distances كـfallback للأزواج اللي مش موجودة. مفيش أي معامل تقديري.
const fs = require('node:fs');
const path = require('node:path');

const ALIAS = {
  'ابوكبير': 'أبو كبير',
  'بور سعيد': 'بورسعيد',
  'كفرالشيخ': 'كفر الشيخ',
  'السادات': 'مدينة السادات',
  'اكتوبر': 'السادس من أكتوبر',
};

const norm = (s) => {
  let x = String(s == null ? '' : s).trim();
  x = x.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return x.split(/\s+/).join(' ');
};

let _dir = null, _idx = null, _byName = null;
const _rows = new Map();

function dir() {
  if (_dir) return _dir;
  let d = '';
  try { const S = require('./db').getSettings() || {}; d = String(S.distances_dir || '').trim(); } catch (e) { d = ''; }
  if (!d) d = path.join(process.env.HOME || '', 'domains', 'diziel.com', 'public_html', 'distances');
  _dir = d;
  return _dir;
}

function index() {
  if (_idx) return _idx;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir(), 'index.json'), 'utf8'));
    _idx = j;
    _byName = new Map();
    for (const c of (j.cities || [])) { const k = norm(c.name); if (!_byName.has(k)) _byName.set(k, c); }
  } catch (e) { _idx = { cities: [] }; _byName = new Map(); }
  return _idx;
}

function cityOf(placeName) {
  index();
  const raw = String(placeName == null ? '' : placeName).trim();
  if (!raw) return null;
  const alias = ALIAS[raw] || ALIAS[norm(raw)];
  return _byName.get(norm(alias || raw)) || null;
}

function rowOf(city) {
  const f = city && city.file;
  if (!f) return null;
  if (_rows.has(f)) return _rows.get(f);
  let r = null;
  try { r = JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8')); } catch (e) { r = null; }
  _rows.set(f, r);
  return r;
}

// المصدر الرسمي: place_distances بكود المكان
function pairKm(aCode, bCode) {
  const a = String(aCode || '').trim(), b = String(bCode || '').trim();
  if (!a || !b) return null;
  try {
    const r = require('./db').db.prepare('SELECT km FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?) LIMIT 1').get(a, b, b, a);
    if (r && +r.km > 0) return Math.round(+r.km * 10) / 10;
  } catch (e) {}
  return null;
}

function osrmKm(fromName, toName) {
  const a = cityOf(fromName), b = cityOf(toName);
  if (!a || !b) return null;
  if (a.i === b.i) return 0;
  const row = rowOf(a);
  if (!row || !Array.isArray(row.d)) return null;
  const m = row.d[b.i];
  return Number.isFinite(+m) && +m > 0 ? Math.round((+m / 1000) * 10) / 10 : null;
}

// الواجهة الواحدة: كود أولًا، وبعده الاسم على ملفات OSRM
function routeKm(fromCode, toCode, fromName, toName) {
  const p = pairKm(fromCode, toCode);
  if (p != null && p > 0) return { km: p, source: 'place_distances' };
  const o = osrmKm(fromName, toName);
  if (o != null && o > 0) return { km: o, source: 'osrm_table' };
  return { km: null, source: null };
}

function straightKm(a, b) {
  if (!a || !b || a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(+b.lat - +a.lat), dLng = rad(+b.lng - +a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(+a.lat)) * Math.cos(rad(+b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

module.exports = { routeKm, pairKm, osrmKm, cityOf, straightKm, ALIAS, norm, dir };
