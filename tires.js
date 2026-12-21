'use strict';
// ============================================================================
// tires.js — إدارة عمر الإطارات (بند: إدارة عمر الإطارات)
//   الكيان: إطار واحد = سجل واحد (رقم/سيريال، مقاس، ماركة، العربية، التركيب، العداد، الخلع، التكلفة).
//   العمر المتوقع بالكيلومترات، والاستهلاك الفعلي من فرق العداد، وتكلفة الكيلومتر،
//   وتنبيه قبل نهاية العمر المتوقع (الحد من الإعدادات، مش رقم مخترع في الكود).
//   العداد الحالي بيتاخد من آخر قراءة عدّاد في تعبئات السولار لنفس العربية — وإن مفيش،
//   النظام بيقول «مفيش قراءة عدّاد» بدل ما يخمّن.
//
//   GET  /api/tires?truck=&state=          الإطارات
//   GET  /api/tires/alerts                 اللي قربت تخلص
//   GET  /api/tires/summary                ملخص لكل عربية
//   POST /api/tires/install {serial,size,brand,truck,position,odo,cost,expected_km}
//   POST /api/tires/remove  {code|serial, odo, reason}
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('tires.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS tire_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, serial TEXT, size TEXT, brand TEXT,
    truck TEXT, position TEXT, install_at TEXT, install_odo REAL, remove_at TEXT, remove_odo REAL,
    remove_reason TEXT, state TEXT NOT NULL DEFAULT 'في الخدمة', cost REAL, expected_km REAL,
    note TEXT, created_at TEXT, updated_at TEXT)`);
  x.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_tire_serial_service ON tire_units(serial) WHERE state=\'في الخدمة\'');
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_tire_truck ON tire_units(truck, state)');
}
const N = (v) => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const r2 = (v) => (v == null ? null : Math.round(Number(v) * 100) / 100);
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();
const DEFAULT_WARN_KM = 5000;

function warnKm(v) {
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  let s = null; try { s = (DB().getSettings && DB().getSettings()) || {}; } catch (e) { s = null; }
  const fromSettings = s && s.tires && Number(s.tires.warn_km);
  return Number.isFinite(fromSettings) && fromSettings > 0 ? fromSettings : DEFAULT_WARN_KM;
}

// العداد الحالي: آخر قراءة عدّاد مسجلة على تعبئة سولار لنفس العربية
function truckOdo(truck) {
  const x = DB();
  try {
    const r = x.db.prepare('SELECT MAX(odometer) o, MAX(date) d FROM fuel_fills WHERE truck=? AND odometer > 0').get(String(truck));
    return r && r.o ? { odo: Number(r.o), at: r.d || null } : null;
  } catch (e) { return null; }
}

function list(opts) {
  opts = opts || {}; const x = DB(); ensure();
  let sql = 'SELECT * FROM tire_units WHERE 1=1'; const args = [];
  if (opts.truck) { sql += ' AND truck=?'; args.push(String(opts.truck)); }
  if (opts.state) { sql += ' AND state=?'; args.push(String(opts.state)); }
  sql += ' ORDER BY id DESC LIMIT 2000';
  let rows = []; try { rows = x.db.prepare(sql).all(...args); } catch (e) { rows = []; }
  return rows.map(t => decorate(t));
}

function decorate(t) {
  const installOdo = N(t.install_odo), removeOdo = N(t.remove_odo);
  const expected = N(t.expected_km), cost = N(t.cost);
  const inService = t.state === 'في الخدمة';
  const cur = inService ? truckOdo(t.truck) : null;
  const usedKm = (removeOdo != null && installOdo != null) ? removeOdo - installOdo : (inService && cur && installOdo != null ? cur.odo - installOdo : null);
  const remaining = (expected != null && usedKm != null) ? expected - usedKm : null;
  return Object.assign({}, t, {
    used_km: usedKm == null ? null : Math.round(usedKm * 10) / 10,
    remaining_km: remaining == null ? null : Math.round(remaining * 10) / 10,
    used_pct: (expected && usedKm != null) ? Math.round((usedKm / expected) * 1000) / 10 : null,
    cost_per_km: (cost != null && usedKm && usedKm > 0) ? Math.round((cost / usedKm) * 10000) / 10000 : null,
    current_odo: cur ? cur.odo : null,
    odo_source: inService ? (cur ? 'fuel_fills' : null) : 'remove_odo'
  });
}

function install(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const serial = String(input.serial || '').trim();
  const truck = String(input.truck || '').trim();
  const odo = N(input.odo);
  if (!serial) { const e = new Error('رقم الإطار (السيريال) مطلوب'); e.status = 400; throw e; }
  if (!truck) { const e = new Error('العربية مطلوبة'); e.status = 400; throw e; }
  if (!(odo > 0)) { const e = new Error('قراءة العداد وقت التركيب مطلوبة (أكبر من صفر)'); e.status = 400; throw e; }
  const dup = x.db.prepare("SELECT code,truck FROM tire_units WHERE serial=? AND state='في الخدمة'").get(serial);
  if (dup) { const e = new Error('الإطار ' + serial + ' مركّب بالفعل على ' + (dup.truck || 'عربية') + ' — اخلعه الأول'); e.status = 400; throw e; }
  const at = nowIso(x);
  let code = null;
  const n = (x.db.prepare('SELECT COUNT(*) c FROM tire_units').get().c || 0) + 1;
  code = 'TIR-' + String(n).padStart(4, '0');
  x.db.prepare('INSERT INTO tire_units(code,serial,size,brand,truck,position,install_at,install_odo,state,cost,expected_km,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, serial, input.size || null, input.brand || null, truck, input.position || null, input.install_at || at.slice(0, 10), odo, 'في الخدمة', N(input.cost), N(input.expected_km), input.note || null, at, at);
  try { x.audit((user && (user.username || user.name)) || 'system', 'tire_install', 'tire_units', code, { serial, truck, odo }); } catch (e) { }
  return { ok: true, code, serial, truck, install_odo: odo };
}

function remove(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const key = String(input.code || input.serial || '').trim();
  const odo = N(input.odo);
  if (!key) { const e = new Error('رقم الإطار مطلوب'); e.status = 400; throw e; }
  if (!(odo > 0)) { const e = new Error('قراءة العداد وقت الخلع مطلوبة (أكبر من صفر)'); e.status = 400; throw e; }
  const t = x.db.prepare('SELECT * FROM tire_units WHERE code=? OR serial=? ORDER BY (state=\'في الخدمة\') DESC LIMIT 1').get(key, key);
  if (!t) { const e = new Error('الإطار غير موجود'); e.status = 404; throw e; }
  if (t.state !== 'في الخدمة') { const e = new Error('الإطار ' + t.code + ' مش في الخدمة (حالته: ' + t.state + ')'); e.status = 400; throw e; }
  if (odo < Number(t.install_odo || 0)) { const e = new Error('عداد الخلع أقل من عداد التركيب (' + t.install_odo + ')'); e.status = 400; throw e; }
  const at = nowIso(x);
  const state = /تلف|تالف|مثقوب|انفجر/.test(String(input.reason || '')) ? 'تالف' : 'مخزون';
  x.db.prepare('UPDATE tire_units SET remove_at=?, remove_odo=?, remove_reason=?, state=?, updated_at=? WHERE id=?').run(input.remove_at || at.slice(0, 10), odo, input.reason || null, state, at, t.id);
  try { x.audit((user && (user.username || user.name)) || 'system', 'tire_remove', 'tire_units', t.code, { odo, reason: input.reason || null, km: odo - Number(t.install_odo || 0) }); } catch (e) { }
  const km = Math.round((odo - Number(t.install_odo || 0)) * 10) / 10;
  return { ok: true, code: t.code, km, state, cost_per_km: (N(t.cost) != null && km > 0) ? Math.round((N(t.cost) / km) * 10000) / 10000 : null };
}

function alerts(opts) {
  opts = opts || {};
  const km = warnKm(opts.warn_km);
  const rows = list({ state: 'في الخدمة' });
  const out = rows.filter(t => t.remaining_km != null && t.remaining_km <= km).map(t => ({
    code: t.code, serial: t.serial, truck: t.truck, position: t.position, size: t.size,
    used_km: t.used_km, expected_km: N(t.expected_km), remaining_km: t.remaining_km, current_odo: t.current_odo
  }));
  const unknown = rows.filter(t => t.remaining_km == null).map(t => ({ code: t.code, serial: t.serial, truck: t.truck, why: N(t.expected_km) == null ? 'مفيش عمر متوقع مسجل' : 'مفيش قراءة عدّاد للعربية' }));
  return { warn_km: km, count: out.length, rows: out, unknown_count: unknown.length, unknown };
}

function summary() {
  const x = DB(); ensure();
  const rows = list({});
  const byTruck = new Map();
  for (const t of rows) {
    const k = t.truck || '—';
    const g = byTruck.get(k) || { truck: k, in_service: 0, stored: 0, scrapped: 0, cost: 0, km: 0 };
    if (t.state === 'في الخدمة') g.in_service++; else if (t.state === 'تالف') g.scrapped++; else g.stored++;
    if (t.cost != null) g.cost += Number(t.cost);
    if (t.used_km != null) g.km += Number(t.used_km);
    byTruck.set(k, g);
  }
  return { trucks: [...byTruck.values()].map(g => Object.assign({}, g, { cost: r2(g.cost), avg_cost_per_km: (g.km > 0 ? Math.round((g.cost / g.km) * 10000) / 10000 : null) })).sort((a, b) => b.in_service - a.in_service), total_tires: rows.length };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'tires') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'reviewer', 'executive', 'operations', 'ops_mgr', 'data', 'fleet_mgr', 'accountant', 'fin_mgr'];
  const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'data', 'fleet_mgr'];
  if (!SEE.includes(role)) throw forbid('ملف الإطارات للتشغيل والأسطول');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'alerts') return send(res, 200, alerts({ warn_km: url.searchParams.get('warn_km') })), true;
  if (method === 'GET' && p[1] === 'summary') return send(res, 200, summary()), true;
  if (method === 'GET' && !p[1]) return send(res, 200, { count: list({ truck: url.searchParams.get('truck'), state: url.searchParams.get('state') }).length, rows: list({ truck: url.searchParams.get('truck'), state: url.searchParams.get('state') }) }), true;
  if (method === 'POST' && p[1] === 'install') { if (!WRITE.includes(role)) throw forbid('تركيب الإطارات للتشغيل والأسطول'); const b = await readBody(req); return send(res, 200, install(b, u)), true; }
  if (method === 'POST' && p[1] === 'remove') { if (!WRITE.includes(role)) throw forbid('خلع الإطارات للتشغيل والأسطول'); const b = await readBody(req); return send(res, 200, remove(b, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, list, install, remove, alerts, summary, truckOdo, warnKm, DEFAULT_WARN_KM };
