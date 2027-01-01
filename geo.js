'use strict';
// 2026-12-07 (قرار محمد): بروكسي البحث الجغرافي.
//   السبب: الصفحة بتتنادى بس من نفس الأصل (CSP connect-src 'self')، فNominatim المباشر كان بيترفض.
//   المزوّد بيتنادى من السيرفر بـUser-Agent واضح، ونتايج البحث بتتخزن ٢٤ ساعة، والعكس بيتقرّب ٥ خانات.
//   إن سقط المزود: نرجع إلى جدول المدن/المراكز المصري المحلي، وإن لم يوجد نرجع فارغًا لكي تعرض الواجهة إدخالًا يدويًا.
const D = require('./db');
const TTL = 24 * 3600 * 1000;
const UA = 'Diziel/1.0 (geocoding proxy)';

// إحداثيات تقريبية لمركز كل مدينة/منطقة — للاحتياطي المحلي فقط، والعميل بيقدر يعدّل النقطة على الخريطة
const SEED = [
  ['العاشر من رمضان', '10th of Ramadan', 'مدينة', 30.29001, 31.74934, 'الشرقية'],
  ['بدر', 'Badr', 'مدينة', 30.13639, 31.71556, 'البحيرة'],
  ['السادات', 'Sadat City', 'مدينة', 30.36472, 30.52222, 'المنوفية'],
  ['٦ أكتوبر', '6th of October', 'مدينة', 29.92861, 30.91861, 'الجيزة'],
  ['الشيخ زايد', 'Sheikh Zayed', 'مدينة', 30.01222, 30.97861, 'الجيزة'],
  ['القاهرة', 'Cairo', 'محافظة', 30.04442, 31.23571, 'القاهرة'],
  ['الجيزة', 'Giza', 'محافظة', 30.01306, 31.20885, 'الجيزة'],
  ['الإسكندرية', 'Alexandria', 'محافظة', 31.20009, 29.91874, 'الإسكندرية'],
  ['الدخيلة', 'Dekheila', 'ميناء', 31.11833, 29.80000, 'الإسكندرية'],
  ['بورسعيد', 'Port Said', 'محافظة', 31.26531, 32.30187, 'بورسعيد'],
  ['دمياط', 'Damietta', 'محافظة', 31.41648, 31.81332, 'دمياط'],
  ['السويس', 'Suez', 'محافظة', 29.96683, 32.54981, 'السويس'],
  ['العين السخنة', 'Ain Sokhna', 'ميناء', 29.60000, 32.33333, 'السويس'],
  ['الإسماعيلية', 'Ismailia', 'محافظة', 30.60427, 32.27146, 'الإسماعيلية'],
  ['طنطا', 'Tanta', 'مدينة', 30.78847, 31.00192, 'الغربية'],
  ['المنصورة', 'Mansoura', 'مدينة', 31.03637, 31.38069, 'الدقهلية'],
  ['الزقازيق', 'Zagazig', 'مدينة', 30.58768, 31.50200, 'الشرقية'],
  ['بنها', 'Banha', 'مدينة', 30.45977, 31.18478, 'القليوبية'],
  ['بني سويف', 'Beni Suef', 'محافظة', 29.07441, 31.09785, 'بني سويف'],
  ['الفيوم', 'Fayoum', 'محافظة', 29.30995, 30.84180, 'الفيوم'],
  ['المنيا', 'Minya', 'محافظة', 28.10988, 30.75030, 'المنيا'],
  ['أسيوط', 'Asyut', 'محافظة', 27.18328, 31.18538, 'أسيوط'],
  ['سوهاج', 'Sohag', 'محافظة', 26.55695, 31.69478, 'سوهاج'],
  ['قنا', 'Qena', 'محافظة', 26.16418, 32.72671, 'قنا'],
  ['الأقصر', 'Luxor', 'محافظة', 25.68724, 32.63964, 'الأقصر'],
  ['أسوان', 'Aswan', 'محافظة', 24.08894, 32.89983, 'أسوان'],
  ['مرسى مطروح', 'Marsa Matruh', 'محافظة', 31.35434, 27.23725, 'مطروح'],
  ['الغردقة', 'Hurghada', 'مدينة', 27.25790, 33.81161, 'البحر الأحمر'],
  ['شرم الشيخ', 'Sharm El Sheikh', 'مدينة', 27.91582, 34.32995, 'جنوب سيناء'],
  ['العريش', 'Arish', 'مدينة', 31.13159, 33.79844, 'شمال سيناء'],
  ['رأس غارب', 'Ras Gharib', 'مدينة', 28.35831, 33.07803, 'البحر الأحمر'],
  ['سفاجا', 'Safaga', 'ميناء', 26.74914, 33.93874, 'البحر الأحمر'],
  ['قفط', 'Qift', 'مدينة', 26.00000, 32.81667, 'قنا'],
  ['برج العرب', 'Borg El Arab', 'مدينة', 30.91667, 29.55000, 'الإسكندرية'],
  ['العلمين', 'El Alamein', 'مدينة', 30.83000, 28.95000, 'مطروح'],
  ['السلوم', 'Sallum', 'مدينة', 31.55389, 25.15806, 'مطروح'],
  ['أبو سمبل', 'Abu Simbel', 'مدينة', 22.33722, 31.62583, 'أسوان'],
  ['توشكى', 'Toshka', 'منطقة', 22.90000, 31.30000, 'أسوان'],
  ['العاصمة الإدارية', 'New Administrative Capital', 'مدينة', 30.01667, 31.75000, 'القاهرة']
];

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec('CREATE TABLE IF NOT EXISTS geo_cache (key TEXT PRIMARY KEY, at INTEGER, payload TEXT)');
  D.db.exec('CREATE TABLE IF NOT EXISTS geo_places (id INTEGER PRIMARY KEY AUTOINCREMENT, name_ar TEXT, name_en TEXT, kind TEXT, lat REAL, lng REAL, region TEXT)');
  const n = D.db.prepare('SELECT COUNT(*) c FROM geo_places').get().c;
  if (!n) { const ins = D.db.prepare('INSERT INTO geo_places(name_ar,name_en,kind,lat,lng,region) VALUES(?,?,?,?,?,?)'); for (const r of SEED) ins.run(...r); }
  ready = true;
}
const norm = (s) => String(s || '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const nowMs = () => Date.now();
function cacheGet(key) { try { const r = D.db.prepare('SELECT payload,at FROM geo_cache WHERE key=?').get(key); if (r && nowMs() - Number(r.at) < TTL) return JSON.parse(r.payload); } catch (e) {} return null; }
function cachePut(key, val) { try { D.db.prepare('INSERT INTO geo_cache(key,at,payload) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at, payload=excluded.payload').run(key, nowMs(), JSON.stringify(val)); } catch (e) {} }
function localSearch(q) {
  const n = norm(q); if (!n) return [];
  const rows = D.db.prepare('SELECT name_ar,name_en,kind,lat,lng,region FROM geo_places').all();
  return rows.filter(r => norm(r.name_ar).includes(n) || norm(r.name_en).toLowerCase().includes(n.toLowerCase()))
    .slice(0, 8)
    .map(r => ({ lat: String(r.lat), lon: String(r.lng), display_name: [r.name_ar, r.kind, r.region].filter(Boolean).join(', '), name_ar: r.name_ar || '', name_en: r.name_en || '', local: true }));   // DZPLACE-MODEL-NO-ENGLISH-NAME-01: العمود موجود في geo_places ومكانش بيتبعت
}
function nearestLocal(lat, lng) {
  const rows = D.db.prepare('SELECT name_ar,name_en,kind,region,lat,lng FROM geo_places').all();
  let best = null, bd = Infinity;
  for (const r of rows) { const d = Math.hypot(r.lat - lat, r.lng - lng); if (d < bd) { bd = d; best = r; } }
  return best && bd < 0.5 ? best : null;   // ~55 كم: أقرب مدينة كبيرة
}
async function get(url) { const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json', 'Accept-Language': 'ar' }, signal: AbortSignal.timeout(6000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }

const hav = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)); };
// مسافة الطريق بالكيلومتر بين نقطتين. المزوّد OSRM العام (بدون مفتاح). لو وقع: مسافة مباشرة × 1.3 ونعلّمها «estimate».
async function roadKm(la, ln, lb, lg) {
  const q = [la, ln, lb, lg].map(Number); if (q.some(v => !Number.isFinite(v)) || Math.abs(q[0]) > 90 || Math.abs(q[2]) > 90 || Math.abs(q[1]) > 180 || Math.abs(q[3]) > 180) return null;
  const r4 = q.map(v => Math.round(v * 1e4) / 1e4); const ck = 'd2|' + r4.join('|');   // 2026-12-14: نسخة جديدة بعد إضافة الزمن
  const hit = cacheGet(ck); if (hit) return hit;
  try {
    const o = await get('https://router.project-osrm.org/route/v1/driving/' + r4[1] + ',' + r4[0] + ';' + r4[3] + ',' + r4[2] + '?overview=false');
    const m = o && o.code === 'Ok' && o.routes && o.routes[0] && Number(o.routes[0].distance);
    const sec = o && o.routes && o.routes[0] && Number(o.routes[0].duration);
    if (m > 0) { const out = { km: Math.round(m / 100) / 10, minutes: Number.isFinite(sec) && sec > 0 ? Math.round(sec / 60) : null, kind: 'road' }; cachePut(ck, out); return out; }
  } catch (e) {}
  return { km: Math.round(hav(r4[0], r4[1], r4[2], r4[3]) * 1.3 * 10) / 10, kind: 'estimate' };
}

async function route({ res, p, method, url, send, bad }) {
  if (p[0] !== 'geo' || method !== 'GET') return false;
  ensure();
  const q = String(url.searchParams.get('q') || '').trim();
  if (p[1] === 'search') {
    if (q.length < 2) return send(res, 200, []), true;
    const loc = localSearch(q); if (loc.length) return send(res, 200, loc), true;
    const ck = 's|' + norm(q).toLowerCase();
    const hit = cacheGet(ck); if (hit) return send(res, 200, hit), true;
    try {
      const out = await get('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=eg&accept-language=ar&q=' + encodeURIComponent(q));
      const slim = (Array.isArray(out) ? out : []).map(x => ({ lat: x.lat, lon: x.lon, display_name: x.display_name }));
      if (slim.length) cachePut(ck, slim);
      return send(res, 200, slim), true;
    } catch (e) { return send(res, 200, []), true; }   // الواجهة بتعرض الإدخال اليدوي
  }
  if (p[1] === 'route') {
    const sp = url.searchParams; const r = await roadKm(sp.get('flat'), sp.get('flng'), sp.get('tlat'), sp.get('tlng'));
    if (!r) throw bad('إحداثيات غير صحيحة'); return send(res, 200, r), true;
  }
  if (p[1] === 'reverse') {
    const lat = Number(url.searchParams.get('lat')), lng = Number(url.searchParams.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw bad('إحداثيات غير صحيحة');
    const rl = Math.round(lat * 1e5) / 1e5, rg = Math.round(lng * 1e5) / 1e5;
    const ck = 'r|' + rl + '|' + rg;
    const hit = cacheGet(ck); if (hit) return send(res, 200, hit), true;
    try {
      const out = await get('https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&zoom=18&lat=' + rl + '&lon=' + rg);
      const slim = { display_name: out && out.display_name ? out.display_name : '' };
      if (slim.display_name) cachePut(ck, slim);
      return send(res, 200, slim), true;
    } catch (e) {
      const n = nearestLocal(rl, rg);
      return send(res, 200, { display_name: n ? [n.name_ar, n.kind, n.region].filter(Boolean).join(', ') : '', name_ar: n ? (n.name_ar || '') : '', name_en: n ? (n.name_en || '') : '' }), true;
    }
  }
  // 2026-12-14: المسافة بين مكانين. بتقبل أسماء أماكن أو إحداثيات "lat,lng".
  // الزمن ملاكي (basis:'car')، وزمن الشاحنة فاضي/محمل محسوب من الزمن الأصلي بمعاملات القاعدة.
  // الوجهات الدولية تُحسب على طرفين: مكان التحميل ← المعبر ← وجهة التسليم، وكل المعابر تُرجع كخيارات.
  if (p[1] === 'distance') {
    const GC = require('./geocatalog');
    const from = String(url.searchParams.get('from') || '').trim();
    const to = String(url.searchParams.get('to') || '').trim();
    const xg = String(url.searchParams.get('crossing') || '').trim();
    if (!from || !to) throw bad('يجب إدخال from و to');
    const isCoord = (v) => /^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$/.test(v);
    const coordPair = (v) => { const a = v.split(','); return { lat: Number(a[0]), lng: Number(a[1]) }; };
    const withTimes = (o) => {
      const f = GC.truckFactors();
      const car = o.duration_min == null ? null : o.duration_min;
      return Object.assign(o, {
        duration_min: car, minutes: car, basis: 'car',
        truck_empty_min: car == null ? null : Math.round(car * f.empty),
        truck_loaded_min: car == null ? null : Math.round(car * f.loaded),
        default_basis: 'loaded', truck_factors: f
      });
    };
    // وجهة دولية: كل المعابر كخيارات، وأقرب معبر كاقتراح
    const intl = GC.intlCode(to);
    if (intl) {
      const opts = [];
      for (const x of GC.crossings()) {
        const l1 = GC.pairKm(from, x.code), l2 = GC.pairKm(x.code, intl);
        if (l1 && l2 && l1.km > 0 && l2.km > 0) opts.push({
          crossing: x.name, crossing_code: x.code, km: Math.round((l1.km + l2.km) * 10) / 10,
          duration_min: (l1.duration_min != null && l2.duration_min != null) ? l1.duration_min + l2.duration_min : null,
          leg_from_km: l1.km, leg_to_km: l2.km
        });
      }
      if (!opts.length) return send(res, 200, { ok: false, km: null, reason: 'مسافة الوجهة الدولية غير محتسبة من أي معبر حتى الآن' }), true;
      const rule = GC.crossingRule(to);
      const excluded = opts.filter(o => !rule.allowed.includes(o.crossing)).map(o => ({ crossing: o.crossing, km: o.km, reason: 'ليست على طريق هذه الوجهة' }));
      const kept = opts.filter(o => rule.allowed.includes(o.crossing));
      if (!kept.length) return send(res, 200, { ok: false, km: null, reason: 'لا يوجد معبر منطقي محتسب لهذه الوجهة', excluded }), true;
      const suggested = kept.slice().sort((a, b) => a.km - b.km)[0];
      const chosen = xg ? (kept.find(o => o.crossing === xg || o.crossing_code === xg) || null) : suggested;
      if (!chosen) return send(res, 200, { ok: false, km: null, reason: 'المعبر المطلوب ليس على طريق هذه الوجهة أو غير محتسب', options: kept, excluded, suggested: suggested.crossing }), true;
      return send(res, 200, withTimes({ ok: true, km: chosen.km, duration_min: chosen.duration_min, exact: true, source: 'intl-two-leg', crossing: chosen.crossing, crossing_code: chosen.crossing_code, leg_from_km: chosen.leg_from_km, leg_to_km: chosen.leg_to_km, suggested: suggested.crossing, suggested_crossing: suggested.crossing, options: kept, excluded })), true;
    }
    // إحداثيات حرة: حساب مباشر من محرك التوجيه
    if (isCoord(from) && isCoord(to)) {
      const a = coordPair(from), b = coordPair(to);
      const g2 = await roadKm(a.lat, a.lng, b.lat, b.lng);
      if (!g2 || g2.kind !== 'road') return send(res, 200, { ok: false, km: null, reason: 'محرك التوجيه لم يرجع مسافة طريق للنقطتين' }), true;
      return send(res, 200, withTimes({ ok: true, km: g2.km, duration_min: g2.minutes == null ? null : g2.minutes, exact: true, source: 'osrm-live' })), true;
    }
    const pair = GC.pairKm(from, to);
    if (pair && pair.ambiguous) return send(res, 200, { ok: false, km: null, ambiguous: true, side: pair.side, options: pair.options, reason: 'الاسم متكرر، اختار المحافظة' }), true;
    if (pair && pair.km === 0) return send(res, 200, withTimes({ ok: true, km: 0, duration_min: 0, exact: true, source: 'same' })), true;
    if (pair && pair.km > 0) return send(res, 200, withTimes({ ok: true, km: pair.km, duration_min: pair.duration_min, exact: true, source: pair.source })), true;
    const ca = GC.coordsOf(from), cb = GC.coordsOf(to);
    if (ca && cb) { const g2 = await roadKm(ca.lat, ca.lng, cb.lat, cb.lng); if (g2 && g2.kind === 'road') return send(res, 200, withTimes({ ok: true, km: g2.km, duration_min: g2.minutes == null ? null : g2.minutes, exact: true, source: 'osrm-live' })), true; }
    return send(res, 200, { ok: false, km: null, reason: 'المسافة بين المكانين غير محتسبة، فسجّلها يدويًا' }), true;
  }
  // 2026-12-14: كتالوج الأماكن (الاسم + المحافظة + الإحداثيات + المصدر) لشاشة اختيار الموقع
  if (p[1] === 'places') {
    const GC = require('./geocatalog');
    return send(res, 200, GC.list(String(url.searchParams.get('q') || '').trim())), true;
  }
  // 2026-12-14: المعابر الأربعة بإحداثياتهم ومصدرهم (للتطبيق)
  if (p[0] === 'public' && p[1] === 'places' && p[2] === 'crossings') {
    const GC = require('./geocatalog');
    return send(res, 200, { crossings: GC.crossings().map(x => ({ code: x.code, name: x.name, lat: +x.lat, lng: +x.lng, source: x.source })), crossings_i18n: GC.crossings().map(x => Object.assign(require('./i18n').pair(require('./i18n').T.crossings, x.name), { geo_code: x.code })) }), true;
  }
  return false;
}

// 2026-12-10: مدن مؤكدة المصدر — والملف نفسه يقرأه pricing.js (مصدر واحد، لا كتابة مرتين)
try { const PX = require('./places-extra'); for (const p of PX.PLACES_EXTRA) { if (!(p.lat > 0 && p.lng > 0)) continue; if (!SEED.some(s => s[0] === p.ar)) SEED.push([p.ar, p.en || '', p.kind || 'قرية', +p.lat, +p.lng, p.gov || '']); } } catch (e) { /* مايوقفش التحميل */ }

module.exports = { route, ensure, roadKm };
