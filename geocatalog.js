'use strict';
// 2026-12-14: كتالوج الأماكن الموحّد + مسافات الطريق الحقيقية + المعابر.
//   - كل مكان له سطر بإحداثيات ومصدر ودقة ومحافظة. الأسماء المتكررة تفضل كلها بمحافظتها،
//     والاسم المجرد إن كان متكررًا يُرفض (لا اختيار صامت).
//   - المسافة: كم طريق حقيقي (OSRM). الزمن ملاكي duration_min، وزمن الشاحنة يُحسب منه بمعاملات
//     محمد (فارغ ×٢ · محمل ×٣) المخزنة في settings، ودائمًا من الزمن الأصلي لا من ناتج مضروب.
const fs = require('node:fs');
const path = require('node:path');
const D = require('./db');

const CAT = path.join(__dirname, 'geo-catalog.json');
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
  .replace(/[-_.,،()]/g, ' ').replace(/\s+/g, ' ').trim();

let ready = false;

function settingNum(k, dflt) {
  try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(k); const v = r && r.v != null && r.v !== '' ? Number(r.v) : NaN; return Number.isFinite(v) && v > 0 ? v : dflt; } catch (e) { return dflt; }
}
function truckFactors() { return { empty: settingNum('truck_factor_empty', 2), loaded: settingNum('truck_factor_loaded', 3) }; }

function ensure() {
  if (ready) return;
  D.db.exec('CREATE TABLE IF NOT EXISTS geo_city (code TEXT PRIMARY KEY, name TEXT NOT NULL, name_norm TEXT NOT NULL, name_en TEXT, slug TEXT, gov TEXT, lat REAL, lng REAL, source TEXT, confidence TEXT, flags TEXT)');
  D.db.exec('CREATE INDEX IF NOT EXISTS geo_city_norm2 ON geo_city(name_norm)');
  D.db.exec('CREATE TABLE IF NOT EXISTS geo_alias (alias_norm TEXT PRIMARY KEY, code TEXT NOT NULL)');
  D.db.exec('CREATE TABLE IF NOT EXISTS geo_nocoords (name TEXT PRIMARY KEY, name_norm TEXT, reason TEXT, source TEXT)');
  D.db.exec('CREATE TABLE IF NOT EXISTS geo_crossing (code TEXT PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, source TEXT, note TEXT)');
  // P7 (20 ديسمبر 2026): الجدول مكانش بيتعمل في أي هجرة، فالكود كان بيرمي 500 "no such table" على أي قاعدة جديدة
  D.db.exec('CREATE TABLE IF NOT EXISTS place_distances (a_code TEXT NOT NULL, b_code TEXT NOT NULL, km REAL, minutes REAL, duration_min REAL, truck_empty_min REAL, truck_loaded_min REAL, source TEXT, computed_at TEXT, PRIMARY KEY (a_code,b_code))');
  for (const col of ['duration_min', 'truck_empty_min', 'truck_loaded_min']) { try { D.db.exec('ALTER TABLE place_distances ADD COLUMN ' + col + ' REAL'); } catch (e) { if (!/duplicate column name/i.test(String(e && e.message))) console.error('[geocatalog] تعذر إضافة العمود ' + col + ' على place_distances:', e && e.message); } }
  const n = D.db.prepare('SELECT COUNT(*) c FROM geo_city').get().c;
  if (!n) {
    try {
      const catalog = JSON.parse(fs.readFileSync(CAT, 'utf8'));
      const ins = D.db.prepare('INSERT OR REPLACE INTO geo_city(code,name,name_norm,name_en,slug,gov,lat,lng,source,confidence,flags) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
      for (const c of catalog.cities || []) ins.run(c.code, c.name, norm(c.name), c.name_en || '', c.slug || '', c.gov || '', c.lat, c.lng, c.source || '', c.confidence || '', JSON.stringify(c.flags || []));
      for (const e of catalog.extras || []) ins.run(e.code, e.name, norm(e.name), '', '', e.gov || '', e.lat, e.lng, e.source || '', e.confidence || '', '[]');
      const insN = D.db.prepare('INSERT OR REPLACE INTO geo_nocoords(name,name_norm,reason,source) VALUES(?,?,?,?)');
      for (const x of catalog.no_coords || []) insN.run(x.name, norm(x.name), x.reason || '', x.source || '');
    } catch (e) {}
  }
  ready = true;
}

const SEL = 'SELECT code,name,name_en,gov,lat,lng,source FROM geo_city WHERE name_norm=?';

function resolveName(name) {
  ensure();
  const raw = String(name || '').trim();
  if (!raw) return null;
  let rows = D.db.prepare(SEL).all(norm(raw));
  if (!rows.length) {
    const m = raw.match(/^(.*?)\s*[—–]\s*(.+)$/) || raw.match(/^(.*?)\s+-\s+(.+)$/);
    if (m) {
      const nr = norm(m[1]), ng = norm(m[2]);
      rows = D.db.prepare(SEL).all(nr).filter(r => norm(r.gov).includes(ng) || ng.includes(norm(r.gov)));
    }
  }
  if (!rows.length) {
    const al = D.db.prepare('SELECT code FROM geo_alias WHERE alias_norm=?').get(norm(raw));
    if (al) { const r = D.db.prepare('SELECT code,name,name_en,gov,lat,lng,source FROM geo_city WHERE code=?').get(al.code); if (r) rows = [r]; }
  }
  if (rows.length === 1) return { row: rows[0] };
  if (rows.length > 1) return { ambiguous: true, options: rows.map(r => ({ code: r.code, name: r.name, gov: r.gov, label: r.name + ' — ' + (r.gov || '') })) };
  return null;
}

function crossings() { ensure(); try { return D.db.prepare('SELECT code,name,lat,lng,source,note FROM geo_crossing ORDER BY code').all(); } catch (e) { return []; } }

function intlCode(name) {
  ensure();
  const n = norm(name);
  if (!n) return null;
  try { const r = D.db.prepare('SELECT code FROM geo_city WHERE name_norm=? AND code LIKE ?').get(n, 'INT-%'); return r ? r.code : null; } catch (e) { return null; }
}

function codeOf(name) {
  ensure();
  const r = resolveName(name);
  if (r && r.row) return r.row.code;
  const n = norm(name);
  const pl = D.db.prepare('SELECT code,name FROM places WHERE 1=1' + D.noTest('places')).all();
  const p = pl.find(x => norm(x.name) === n);
  if (p) return p.code;
  const xg = crossings().find(x => norm(x.name) === n || x.code === String(name).trim());
  return xg ? xg.code : null;
}

function coordsOf(name) {
  ensure();
  const r = resolveName(name);
  if (r && r.row && r.row.lat != null) return { lat: +r.row.lat, lng: +r.row.lng, source: r.row.source, gov: r.row.gov };
  const n = norm(name);
  const pl = D.db.prepare('SELECT code,name,lat,lng FROM places WHERE 1=1' + D.noTest('places')).all();
  const p = pl.find(x => norm(x.name) === n);
  if (p && p.lat != null) return { lat: +p.lat, lng: +p.lng, source: 'places' };
  const xg = crossings().find(x => norm(x.name) === n || x.code === String(name).trim());
  if (xg) return { lat: +xg.lat, lng: +xg.lng, source: xg.source, gov: 'معبر' };
  return null;
}

// مسافة الطريق المسجلة. الزمن ملاكي، وزمن الشاحنة يُحسب من الزمن الأصلي بمعاملات القاعدة.
function pairKm(a, b) {
  ensure();
  if (!a || !b) return null;
  if (norm(a) && norm(a) === norm(b)) return { km: 0, duration_min: 0, minutes: 0, truck_empty_min: 0, truck_loaded_min: 0, basis: 'car', source: 'same' };
  const ra = resolveName(a), rb = resolveName(b);
  if (ra && ra.ambiguous) return { ambiguous: true, side: 'from', options: ra.options };
  if (rb && rb.ambiguous) return { ambiguous: true, side: 'to', options: rb.options };
  const ca = /^[A-Z]{2,4}-\d+$/.test(String(a)) ? a : codeOf(a);
  const cb = /^[A-Z]{2,4}-\d+$/.test(String(b)) ? b : codeOf(b);
  if (!ca || !cb) return null;
  const row = D.db.prepare('SELECT km,minutes,duration_min,truck_empty_min,truck_loaded_min,source FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?) ORDER BY km LIMIT 1').get(ca, cb, cb, ca);
  if (!row || !(row.km > 0)) return null;
  const car = row.duration_min != null ? +row.duration_min : (row.minutes != null ? +row.minutes : null);
  const f = truckFactors();
  const empty = car != null ? Math.round(car * f.empty) : (row.truck_empty_min != null ? +row.truck_empty_min : null);
  const loaded = car != null ? Math.round(car * f.loaded) : (row.truck_loaded_min != null ? +row.truck_loaded_min : null);
  return { km: +row.km, duration_min: car, minutes: car, truck_empty_min: empty, truck_loaded_min: loaded, basis: 'car', factors: f, source: row.source || 'table' };
}

function list(q) {
  ensure();
  const term = norm(q);
  const rows = D.db.prepare('SELECT code,name,name_en,slug,gov,gov_ar,lat,lng,source,confidence FROM geo_city ORDER BY name').all();
  const counts = {};
  for (const r of rows) { const n = norm(r.name); counts[n] = (counts[n] || 0) + 1; }
  const shaped = rows.map(r => {
    const govAr = r.gov_ar || (/^(LOC|INT|EXT)-/.test(String(r.code)) ? r.gov : null);
    const displayGov = govAr || r.gov || '';
    return Object.assign({}, r, {
      gov: displayGov, gov_ar: govAr || null, gov_en: r.gov || null,
      label: r.name + (displayGov ? ' — ' + displayGov : ''),
      duplicate: counts[norm(r.name)] > 1
    });
  });
  const filtered = term ? shaped.filter(c => norm(c.name).includes(term) || norm(c.name_en).includes(term) || norm(c.gov_ar).includes(term) || norm(c.gov_en).includes(term)) : shaped;
  return {
    cities: filtered,
    total: shaped.length,
    matched: filtered.length,
    query: q || null,
    no_coords: D.db.prepare('SELECT name,reason,source FROM geo_nocoords ORDER BY name').all(),
    crossings: crossings(),
    truck_factors: truckFactors()
  };
}

// المعبر المنطقي لكل وجهة (قرار محمد 2026-12-14: المعبر غير الواقع على طريق الوجهة يُزال).
// ليبيا = السلوم. الخليج والأردن وسوريا = طابا. رفح حدود فلسطين، وأرقين حدود السودان، ليست على طرق الوجهات هذه.
const CROSS_RULE = { 'ليبيا بنغازي': ['السلوم'], 'الأردن': ['طابا'], 'سوريا نصيب': ['طابا'] };
const CROSS_DEFAULT = ['طابا'];
function crossingRule(destName) {
  const n = norm(destName);
  for (const [k, v] of Object.entries(CROSS_RULE)) if (norm(k) === n) return { allowed: v, why: 'هذه الوجهة تُخدَم من ' + v.join(' / ') };
  return { allowed: CROSS_DEFAULT, why: 'وجهات الخليج بتتخدم من طابا' };
}

module.exports = { ensure, codeOf, coordsOf, pairKm, list, norm, truckFactors, resolveName, crossings, intlCode, crossingRule };
