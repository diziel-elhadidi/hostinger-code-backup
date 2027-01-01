'use strict';
// رادار العربيات الفاضية (قرار محمد 2026-12-15): تطبيق السواق يبعت موقع كل ٥ دقايق،
// والعمليات ترى كل مركبة فارغة على الخريطة بآخر موقع ووقته. والمركبة المشغولة لا تظهر.
// الموقع يُحفظ في truck_positions (آخر نقطة لكل مركبة) + truck_position_history (كل النقاط).
const D = require('./db');

// أرضية دقيقتين بين نقطتين محفوظتين
const MIN_GAP_MS = 120000;
// آخر موقع أقدم من ذلك = غير مباشر
const STALE_MIN = 15;
// UJ-RADAR-STALE-AS-OLD (قرار محمد ٢٥ ديسمبر): حد القِدَم من الإعدادات — مش رقم مكتوب في الكود.
// العربية اللي موقعها قديم بتفضل ظاهرة بحالتها «موقع قديم» وآخر تحديث، مش بتختفي من الرادار.
function staleMin() {
  let v = null;
  try { v = +((D.getSettings() || {}).radar_stale_min); } catch (e) { v = null; }
  return Number.isFinite(v) && v >= 1 && v <= 1440 ? Math.trunc(v) : STALE_MIN;
}
const MAX_ACC = 3000;
const BUSY = "('تم التسليم','مقفلة مالياً','ملغاة')";

function ensure() {
  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS truck_positions(truck TEXT PRIMARY KEY, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER, source TEXT, driver TEXT, updated_at TEXT)');
    D.db.exec('CREATE TABLE IF NOT EXISTS truck_position_history(id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER, source TEXT, driver TEXT)');
    D.db.exec('CREATE INDEX IF NOT EXISTS ix_tph_truck ON truck_position_history(truck, ts)');
  } catch (e) { /* موجود */ }
}
function truckOfDriver(driverCode) {
  try { const r = D.db.prepare("SELECT truck FROM driver_links WHERE driver=? AND status='active' ORDER BY id DESC LIMIT 1").get(String(driverCode || '')); return r ? r.truck : null; } catch (e) { return null; }
}
function save(truck, driver, body) {
  ensure();
  const lat = +body.lat, lng = +body.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return { ok: false, error: 'موقع غير صالح' };
  const acc = Number.isFinite(+body.acc) && +body.acc >= 0 ? Math.round(+body.acc) : null;
  if (acc != null && acc > MAX_ACC) return { ok: false, error: 'دقة الموقع ضعيفة' };
  const now = Date.now();
  const prev = D.db.prepare('SELECT ts FROM truck_positions WHERE truck=?').get(String(truck));
  if (prev && now - prev.ts < MIN_GAP_MS) return { ok: true, skipped: 'قريب جدًا من آخر نقطة', next_in_s: Math.ceil((MIN_GAP_MS - (now - prev.ts)) / 1000) };
  const sp = Number.isFinite(+body.speed) && +body.speed >= 0 ? Math.round(+body.speed) : null;
  const src = String(body.source || 'driver_app').slice(0, 30);
  D.tx(() => {
    D.db.prepare('INSERT INTO truck_positions(truck,lat,lng,acc,speed,ts,source,driver,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(truck) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,acc=excluded.acc,speed=excluded.speed,ts=excluded.ts,source=excluded.source,driver=excluded.driver,updated_at=excluded.updated_at').run(String(truck), lat, lng, acc, sp, now, src, driver || null, D.now());
    D.db.prepare('INSERT INTO truck_position_history(truck,lat,lng,acc,speed,ts,source,driver) VALUES(?,?,?,?,?,?,?,?)').run(String(truck), lat, lng, acc, sp, now, src, driver || null);
  });
  D.bump();
  return { ok: true, truck: String(truck), ts: now };
}
// UJ-RADAR-RADIUS-SETTINGS (قرار محمد ٢٥ ديسمبر): العميل يختار نطاق البحث من قايمة في الإعدادات.
// القايمة من settings.radar_radii — أرقام بالكيلومتر أو «مصر كل»؛ ولو الإعداد غلط بنرجع الافتراضي.
const RADII_DEFAULT = [25, 50, 100, 250];   // UJ-RADAR-RADIUS-FROM-SETTINGS (قرار محمد ٢٥ ديسمبر): بذرة الأدمن — بتتعدل من الإعدادات
function radii() {
  let v = null;
  try { v = (D.getSettings() || {}).radar_radii; } catch (e) { v = null; }
  const arr = Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? v.split(',') : null);
  if (!arr) return RADII_DEFAULT.slice();
  const clean = arr.map((x) => String(x).trim()).filter(Boolean).map((x) => (/^[0-9]+$/.test(x) ? +x : x)).filter((x) => (typeof x === "number" ? x > 0 && x <= 2000 : x === "مصر كل"));
  return clean.length ? clean : RADII_DEFAULT.slice();
}
// UJ-RADAR-RETURNING-EMPTY (قرار محمد ٢٥ ديسمبر): العربية الفاضية الراجعة في اتجاه موقع التحميل
// تظهر في الرادار **باتجاهها** — مش نقطة سايبة. الاتجاه من آخر نقطتين في السجل.
const R_EARTH = 6371;
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;
function bearingDeg(a, b) {   // من نقطة لنقطة (٠ = شمال)
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}
function kmBetween(a, b) {
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}
const DIRS = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
function dirAr(deg) { return DIRS[Math.round(((deg % 360) + 360) % 360 / 45) % 8]; }

function emptyTrucks(opts) {
  const o = opts || {};
  const ref = (Number.isFinite(+o.lat) && Number.isFinite(+o.lng)) ? { lat: +o.lat, lng: +o.lng } : null;
  const radius = Number.isFinite(+o.radius_km) && +o.radius_km > 0 ? +o.radius_km : null;
  ensure();
  const rows = D.db.prepare("SELECT code, head_plate, type, tons, status, supplier, owner1, agent FROM trucks WHERE COALESCE(is_archived,0)=0" + D.noTest('trucks')).all();
  const busy = new Set(D.db.prepare("SELECT DISTINCT truck FROM operations WHERE COALESCE(truck,'')<>'' AND status NOT IN " + BUSY).all().map((r) => r.truck));
  const pos = new Map(D.db.prepare('SELECT truck,lat,lng,acc,speed,ts,source,driver FROM truck_positions').all().map((r) => [r.truck, r]));
  // UJ-DEP-22 (2026-12-21): الوكيل المسؤول عن العربية بيظهر بالاسم في الرادار — مش كود لوحده
  let agents = new Map(); try { agents = new Map(D.db.prepare('SELECT code, name FROM agents WHERE 1=1' + D.noTest('agents')).all().map((r) => [r.code, r.name])); } catch (e) { agents = new Map(); }
  const now = Date.now();
  // آخر نقطتين لكل عربية → الاتجاه
  const hist = new Map();
  try {
    for (const r of D.db.prepare('SELECT truck,lat,lng,ts FROM truck_position_history ORDER BY ts DESC').all()) {
      const a = hist.get(r.truck) || []; if (a.length < 2) a.push(r); hist.set(r.truck, a);
    }
  } catch (e) { /* السجل مش موجود = مفيش اتجاه */ }
  // آخر موقع تحميل معروف للعربية (من آخر نقلة مرتبطة بطلب له إحداثيات)
  const pick = new Map();
  try {
    for (const r of D.db.prepare("SELECT o.truck, f.from_lat, f.from_lng FROM operations o JOIN offers f ON f.code=o.offer WHERE COALESCE(o.truck,'')<>'' AND " + require('./opsfilter').active('o') + " AND f.from_lat IS NOT NULL AND f.from_lng IS NOT NULL ORDER BY o.id DESC").all()) {
      if (!pick.has(r.truck)) pick.set(r.truck, { lat: +r.from_lat, lng: +r.from_lng });
    }
  } catch (e) { /* مفيش طلبات مربوطة */ }
  function headingOf(code) {
    const a = hist.get(code); if (!a || a.length < 2) return null;
    const [nowPt, prevPt] = a; if (!nowPt || !prevPt || (nowPt.ts === prevPt.ts)) return null;
    const deg = bearingDeg({ lat: +prevPt.lat, lng: +prevPt.lng }, { lat: +nowPt.lat, lng: +nowPt.lng });
    const km = kmBetween({ lat: +prevPt.lat, lng: +prevPt.lng }, { lat: +nowPt.lat, lng: +nowPt.lng });
    if (!(km > 0.05)) return null;   // مفيش حركة = مفيش اتجاه
    return { deg: Math.round(deg), label: dirAr(deg), since_min: Math.max(0, Math.round((now - prevPt.ts) / 60000)), moved_km: km };
  }
  function returningOf(code) {
    const h = headingOf(code), pk = pick.get(code), p = pos.get(code);
    if (!h || !pk || !p) return null;
    const toPick = bearingDeg({ lat: +p.lat, lng: +p.lng }, pk);
    let d = Math.abs(((h.deg - toPick) % 360 + 540) % 360 - 180);
    return { yes: d <= 45, to_pickup_deg: Math.round(toPick), pickup_km: kmBetween({ lat: +p.lat, lng: +p.lng }, pk) };
  }
  // UJ-RADAR-PLATE-HIDDEN-UNTIL-AGREED (قرار محمد ٢٥ ديسمبر): العميل مايشوفش لوحة ولا مالك ولا سواق
  // قبل «تم الاتفاق». الحجب هنا في بناء الرد نفسه — المفاتيح بتتشال خالص، مش بتتفضّي.
  const hideId = !!o.hideIdentity;
  const agreed = new Set();
  if (hideId) {
    const party = String(o.party || '').trim();
    if (party) {
      try {
        for (const r of D.db.prepare("SELECT DISTINCT o.truck FROM operations o JOIN offers f ON f.code=o.offer WHERE COALESCE(o.truck,'')<>'' AND " + require('./opsfilter').active('o') + " AND f.client=? AND f.status IN ('تم الاتفاق','مقفول','مقفلة مالياً','تم التسليم')").all(party)) agreed.add(r.truck);
      } catch (e) { /* مفيش جدول = مفيش اتفاق معروف = الحجب بيفضل */ }
    }
  }
  const out = rows.filter((t) => !busy.has(t.code)).map((t) => {
    const p = pos.get(t.code) || null; const age = p ? Math.max(0, Math.round((now - p.ts) / 60000)) : null;
    return { truck: t.code, plate: t.head_plate || '', type: t.type || '', tons: t.tons == null ? null : +t.tons, status: t.status || '',
      supplier: t.supplier || '', owner: t.owner1 || '', agent: t.agent || '', agent_name: t.agent ? (agents.get(t.agent) || '') : '',
      last: p ? { lat: p.lat, lng: p.lng, acc: p.acc, speed: p.speed, at: new Date(p.ts).toISOString(), age_min: age, state: age <= staleMin() ? 'live' : 'stale', stale: age > staleMin(), source: p.source, driver: p.driver } : null,
      heading: headingOf(t.code), returning: returningOf(t.code),
      ...(ref && p ? { distance_km: kmBetween(ref, { lat: +p.lat, lng: +p.lng }), distance_kind: 'straight', approx: true } : {}) };
  });
  // DEF-196 (قرار محمد ٣١ ديسمبر ٢٠٢٦ عبر main): التقييم عامل ترتيب في ترشيح العربيات —
  // الأعلى يظهر الأول، ومفيش عربية بتتشال ومفيش حد أدنى. عربية مورد مالوش تقييم بترجع آخر
  // القايمة بترتيبها الأصلي (سجل جديد مش عربية وحشة). الحساب لو وقع: مفيش ترتيب، مفيش استبعاد.
  const powerOf = new Map();
  try { for (const p of require('./compute').computeAll().R.parties) if (p && p.power != null) powerOf.set(p.code, p.power); } catch (e) { /* مفيش حساب = مفيش ترتيب */ }
  for (const t of out) { const v = powerOf.has(t.supplier) ? powerOf.get(t.supplier) : null; t.rating = v == null ? null : Math.round(v * 10) / 10; }
  if (hideId) {
    for (const t of out) {
      if (agreed.has(t.truck)) continue;
      delete t.plate; delete t.owner; delete t.agent_name;
      // ٢٨ ديسمبر ٢٠٢٦ (أمر main): الهوية مخفية **دايمًا** لحد «تم الاتفاق» — كان بيسيب
      // كود العربية وكود المورد وكود الوكيل في الرد، ودي هوية زي اللوحة بالحرف (بتتبعت للعميل).
      delete t.supplier; delete t.agent;
      if (t.last) { delete t.last.driver; }
      // كود العربية بيفضل زي ما هو: هو مفتاح الماركر في تطبيق العميل (g4-RADAR-PLATE-HIDDEN-UNTIL-AGREED
      // بيقيس عليه)، ومش هوية ظاهرة زي اللوحة — اللوحة والمالك والوكيل والسواق هم اللي بيتشالوا.
    }
  }
  // RADAR-ONE-TYPE (قرار محمد ٢٥ ديسمبر ٩:٤٥م): الرادار بيعرض نوع عربية واحد بس —
  // الفلتر هنا في بناء الرد، فمفيش عربيات من أنواع تانية بتوصل للعميل أصلاً.
  const only = String(o.type || '').trim();
  const typed = only ? out.filter((t) => String(t.type || '').trim() === only) : out;
  const kept = (!ref || !radius) ? typed : typed.filter((t) => Number.isFinite(t.distance_km) && t.distance_km <= radius);
  // DEF-196: الترتيب بالتقييم بس (مفيش استبعاد) — اللي مالوش تقييم آخر القايمة بنفس ترتيبه.
  return require('./ratingrank').rank(kept, (t) => t.rating);
}
// UJ-RADAR-ROAD-DISTANCE (قرار محمد ٢٥ ديسمبر): مسافة الطريق من محرك التوجيه (geo.roadKm — OSRM).
// الخط المستقيم بيفضل هو الأساس السريع، ولو المحرك رجّع مسافة طريق حقيقية بنستبدلها ونغيّر النوع.
// فشل المحرك = مفيش تغيير (بنفضل على الخط المستقيم المعلَّم «تقريبي») — مفيش أرقام مخترعة.
async function withRoad(opts, list, ref) {
  const o = opts || {};
  if (!ref || !Array.isArray(list) || !list.length) return list;
  let fn = o.roadKm;
  if (!fn) { try { fn = require('./geo').roadKm; } catch (e) { fn = null; } }
  if (typeof fn !== 'function') return list;
  const cap = Number.isFinite(+o.roadMax) ? +o.roadMax : 10;
  const picked = list.filter((t) => t && t.last && Number.isFinite(+t.last.lat) && Number.isFinite(+t.last.lng)).slice(0, cap);
  await Promise.all(picked.map(async (t) => {
    try {
      const r = await fn(ref.lat, ref.lng, +t.last.lat, +t.last.lng);
      if (r && r.kind === 'road' && Number.isFinite(+r.km) && +r.km > 0) {
        t.straight_km = t.distance_km;
        t.distance_km = +r.km;
        t.distance_kind = 'road';
        t.approx = false;
        t.road_minutes = r.minutes == null ? null : r.minutes;
      }
    } catch (e) { /* المحرك وقع = بنكمل بالخط المستقيم */ }
  }));
  return list;
}
async function emptyTrucksRoad(opts) {
  const o = opts || {};
  const ref = (Number.isFinite(+o.lat) && Number.isFinite(+o.lng)) ? { lat: +o.lat, lng: +o.lng } : null;
  const list = emptyTrucks(o);
  return withRoad(o, list, ref);
}

// UJ-RADAR-PLATE-HIDDEN-UNTIL-AGREED: خيارات واجهة العميل بتتحسب من **الدور والجلسة**،
// مش من الريكوست — عميل مايقدرش يبعت hideIdentity=false ولا party بتاع حد تاني.
// أنواع العربيات المتاحة (للخطوة الأولى: العميل يختار النوع قبل الرادار)
function truckTypes() {
  try {
    ensure();
    return D.db.prepare("SELECT DISTINCT type FROM trucks WHERE COALESCE(is_archived,0)=0 AND COALESCE(type,'')<>''" + D.noTest('trucks') + " ORDER BY type").all().map((r) => r.type);
  } catch (e) { return []; }
}

function clientOpts(u, q) {
  const get = (k) => { try { return q && typeof q.get === 'function' ? q.get(k) : null; } catch (e) { return null; } };
  return { lat: get('lat'), lng: get('lng'), radius_km: get('radius_km'),
    type: String(get('type') || '').trim() || null,
    hideIdentity: true, party: String((u && u.party) || '').trim() };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid } = ctx;
  // الموقع من مساحة السواق (/api/driver/position) — بوابة الأدوار بتسمح للسواق بمساحته بس
  if (p[0] === 'driver' && p[1] === 'position' && method === 'POST') {
    if (!u) throw forbid('سجّل الدخول');
    if (String(u.role || '') !== 'driver') throw forbid('إرسال الموقع من حساب السائق فقط');
    const b = (await readBody(req, 4000)) || {};
    const truck = String(b.truck || truckOfDriver(u.party) || '').trim().toUpperCase();
    if (!truck) throw bad('لا توجد مركبة مربوطة بحسابك');
    const r = save(truck, u.party, b);
    if (!r.ok) throw bad(r.error);
    return send(res, 200, r), true;
  }
  // UJ-RADAR-PLATE-HIDDEN-UNTIL-AGREED: نفس الرادار للعميل — بلا هوية عربية لحد «تم الاتفاق».
  if (p[0] === 'radar' && p[1] === 'client' && method === 'GET') {
    if (!u) throw forbid('سجّل الدخول');
    if (['portal', 'client', 'customer'].indexOf(String(u.role || '')) < 0) throw forbid('شاشة الرادار للعميل من حسابه');
    const q = (() => { try { return new URL(req.url, 'http://x').searchParams; } catch (e) { return new URLSearchParams(''); } })();
    const _r = !!(q.get('lat') && q.get('lng'));
    const list = await emptyTrucksRoad(clientOpts(u, q));
    const _type = String(q.get('type') || '').trim();
    return send(res, 200, { ok: true, type: _type || null, need_type: !_type, types: truckTypes(), count: list.length, radii: radii(), distance_kind: _r ? 'straight' : null, approx: _r, radius_km: q.get('radius_km') || null, trucks: list }), true;
  }
  if (p[0] === 'radar' && p[1] === 'empty-trucks' && method === 'GET') {
    if (!u) throw forbid('سجّل الدخول');
    if (['operations', 'ops_mgr', 'admin', 'executive', 'fleet_mgr', 'data'].indexOf(String(u.role || '')) < 0) throw forbid('شاشة الرادار للعمليات والإدارة');
    const q = (() => { try { return new URL(req.url, 'http://x').searchParams; } catch (e) { return new URLSearchParams(''); } })();
    const _ref = !!(q.get('lat') && q.get('lng'));
    const list = await emptyTrucksRoad({ lat: q.get('lat'), lng: q.get('lng'), radius_km: q.get('radius_km') });
    return send(res, 200, { ok: true, count: list.length, available: list.filter((x) => x.last && !(x.last.stale || x.last.state === 'stale')).length, with_position: list.filter((x) => x.last).length, radii: radii(),
      distance_kind: _ref ? 'straight' : null, approx: _ref, radius_km: q.get('radius_km') || null, trucks: list }), true;
  }
  return false;
}
module.exports = { route, ensure, save, emptyTrucks, emptyTrucksRoad, withRoad, truckOfDriver, radii, clientOpts, truckTypes };
