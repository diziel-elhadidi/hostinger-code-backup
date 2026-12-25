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
const RADII_DEFAULT = [10, 50, 100, 250, 500, 'مصر كل'];
function radii() {
  let v = null;
  try { v = (D.getSettings() || {}).radar_radii; } catch (e) { v = null; }
  const arr = Array.isArray(v) ? v : (typeof v === 'string' && v.trim() ? v.split(',') : null);
  if (!arr) return RADII_DEFAULT.slice();
  const clean = arr.map((x) => String(x).trim()).filter(Boolean).map((x) => (/^[0-9]+$/.test(x) ? +x : x)).filter((x) => (typeof x === "number" ? x > 0 && x <= 2000 : x === "مصر كل"));
  return clean.length ? clean : RADII_DEFAULT.slice();
}
function emptyTrucks() {
  ensure();
  const rows = D.db.prepare("SELECT code, head_plate, type, tons, status, supplier, owner1, agent FROM trucks WHERE COALESCE(is_archived,0)=0" + D.noTest('trucks')).all();
  const busy = new Set(D.db.prepare("SELECT DISTINCT truck FROM operations WHERE COALESCE(truck,'')<>'' AND status NOT IN " + BUSY).all().map((r) => r.truck));
  const pos = new Map(D.db.prepare('SELECT truck,lat,lng,acc,speed,ts,source,driver FROM truck_positions').all().map((r) => [r.truck, r]));
  // UJ-DEP-22 (2026-12-21): الوكيل المسؤول عن العربية بيظهر بالاسم في الرادار — مش كود لوحده
  let agents = new Map(); try { agents = new Map(D.db.prepare('SELECT code, name FROM agents WHERE 1=1' + D.noTest('agents')).all().map((r) => [r.code, r.name])); } catch (e) { agents = new Map(); }
  const now = Date.now();
  return rows.filter((t) => !busy.has(t.code)).map((t) => {
    const p = pos.get(t.code) || null; const age = p ? Math.max(0, Math.round((now - p.ts) / 60000)) : null;
    return { truck: t.code, plate: t.head_plate || '', type: t.type || '', tons: t.tons == null ? null : +t.tons, status: t.status || '',
      supplier: t.supplier || '', owner: t.owner1 || '', agent: t.agent || '', agent_name: t.agent ? (agents.get(t.agent) || '') : '',
      last: p ? { lat: p.lat, lng: p.lng, acc: p.acc, speed: p.speed, at: new Date(p.ts).toISOString(), age_min: age, state: age <= staleMin() ? 'live' : 'stale', stale: age > staleMin(), source: p.source, driver: p.driver } : null };
  });
}
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid } = ctx;
  // الموقع من مساحة السواق (/api/driver/position) — بوابة الأدوار بتسمح للسواق بمساحته بس
  if (p[0] === 'driver' && p[1] === 'position' && method === 'POST') {
    if (!u) throw forbid('سجّل الدخول');
    if (String(u.role || '') !== 'driver') throw forbid('إرسال الموقع من حساب السواق بس');
    const b = (await readBody(req, 4000)) || {};
    const truck = String(b.truck || truckOfDriver(u.party) || '').trim().toUpperCase();
    if (!truck) throw bad('لا توجد مركبة مربوطة بحسابك');
    const r = save(truck, u.party, b);
    if (!r.ok) throw bad(r.error);
    return send(res, 200, r), true;
  }
  if (p[0] === 'radar' && p[1] === 'empty-trucks' && method === 'GET') {
    if (!u) throw forbid('سجّل الدخول');
    if (['operations', 'ops_mgr', 'admin', 'executive', 'fleet_mgr', 'data'].indexOf(String(u.role || '')) < 0) throw forbid('شاشة الرادار للعمليات والإدارة');
    const list = emptyTrucks();
    return send(res, 200, { ok: true, count: list.length, with_position: list.filter((x) => x.last).length, radii: radii(), trucks: list }), true;
  }
  return false;
}
module.exports = { route, ensure, save, emptyTrucks, truckOfDriver, radii };
