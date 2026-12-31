'use strict';
// ============================================================================
// capacity.js — الطاقة الاستيعابية والحجز المسبق للعربيات
//   UJ-CAP-1 عربيات متاحة لكل خط · UJ-CAP-2 الطلب المتوقع · UJ-CAP-3 فجوة العرض والطلب
//   UJ-CAP-4 تنبيه نقص التغطية · UJ-CAP-5 توزيع الموارد بين العملاء · UJ-CAP-7 حجز العربية قبل النقلة
//   UJ-CAP-8 تقرير استخدام الأسطول
// العرض من جدول العربيات (حالتها + منطقة عملها)، والطلب من توقّع مسجّل أو من متوسط التاريخ الفعلي.
// كل الحدود من الإعدادات settings.kpi — مفيش رقم ثابت في المنطق.
//
//   GET  /api/capacity?month=YYYY-MM            ملخص الشاشة
//   GET  /api/capacity/routes?month&date        عربيات متاحة لكل خط + الطلب المتوقع + الفجوة
//   GET  /api/capacity/allocation?month=        توزيع الموارد بين العملاء
//   GET  /api/capacity/forecast?period=YYYY-MM  التوقّعات المسجّلة · POST {route,period,expected,note}
//   GET  /api/capacity/reservations?from&to     الحجوزات · POST {truck,route,from_date,to_date,operation,note}
//   POST /api/capacity/reservations/<code>      {status:'ملغي'} يلغي الحجز
//   GET  /api/capacity/fleet?month=             تقرير استخدام الأسطول
// ============================================================================
let _x = null, _injected = false;
function setDb(x) { _x = x; _injected = true; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('capacity.ensure', e.message); }
  return _x;
}
function ensure() {
  const x = _x || DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS capacity_forecast (id INTEGER PRIMARY KEY AUTOINCREMENT, route TEXT NOT NULL, period TEXT NOT NULL,
    expected REAL NOT NULL DEFAULT 0, basis TEXT, note TEXT, by TEXT, at TEXT, updated_at TEXT, UNIQUE(route, period))`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS truck_reservations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, truck TEXT NOT NULL, route TEXT,
    from_date TEXT NOT NULL, to_date TEXT NOT NULL, operation TEXT, status TEXT NOT NULL DEFAULT 'محجوز', note TEXT, by TEXT, at TEXT, updated_at TEXT)`);
}

const N = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const R2 = (v) => Math.round(N(v) * 100) / 100;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const day = (v) => String(v || '').slice(0, 10);
function todayStr() { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function addDays(d, n) { return new Date(new Date(day(d) + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10); }
function daysBetween(a, b) { const t1 = new Date(day(a) + 'T00:00:00Z').getTime(), t2 = new Date(day(b) + 'T00:00:00Z').getTime(); return Number.isFinite(t1) && Number.isFinite(t2) ? Math.round((t2 - t1) / 86400000) : 0; }
function monthRange(m) {
  const mm = /^\d{4}-\d\d$/.test(String(m || '')) ? String(m) : todayStr().slice(0, 7);
  const y = +mm.slice(0, 4), mo = +mm.slice(5, 7);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { month: mm, from: mm + '-01', to: mm + '-' + String(last).padStart(2, '0'), days: last };
}
// نفس مفاتيح الأهداف اللي kpi.js بيحفظها — بنقراها من الإعدادات مباشرة عشان الموديولين مستقلين
const CFG_DEF = { coverage_min_trucks: 1, history_weeks: 8, available_truck_status: 'متاحة', reserve_horizon_days: 7 };
function cfg() {
  const s = (DB().getSettings() || {}).kpi || {};
  return Object.assign({}, CFG_DEF, s);
}
const routeKey = (o) => (String(o.offer_from || o.from_place || '?') + ' → ' + String(o.offer_to || o.to_place || '?')).slice(0, 160);   // 2026-12-21: الخط من العرض لما يكون موجود
const isCancelled = (o) => String(o.status || '') === 'ملغاة';

function opsRows(from, to) {
  const x = DB();
  // 2026-12-21 (دليل السلوك): نفس محرك الحساب اللي الشاشات بتقرا منه — الأعمدة المحسوبة
  // (سعر العميل/المورد، الهامش، العميل، الخط) مش موجودة على جدول operations، فكانت الإيرادات والهوامش بترجع صفر.
  if (!_injected) {
    try {
      const R = (require('./compute').computeAll() || {}).R || {};
      if (Array.isArray(R.operations) && R.operations.length) {
        return R.operations
          .filter((o) => { const d = String(o.start_date || o.delivery_date || '').slice(0, 10); return !!d && d >= from && d <= to; })
          .sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')));
      }
    } catch (e) { /* نكمل بالاستعلام المباشر */ }
  }
  const w = x.noTest('operations', 'o');
  // 2026-12-21 (دليل السلوك): الخط والعميل على العرض (offers) مش على صف العملية —
  // operations ملهاش أعمدة from_place/to_place/client، فكانت كل النقلات بتتجمع في «? → ?» وكل العملاء في «—».
  return x.db.prepare("SELECT o.*, f.from_place AS offer_from, f.to_place AS offer_to, f.client AS offer_client, p.name AS offer_client_name FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN parties p ON p.code=f.client WHERE COALESCE(NULLIF(o.start_date,''), o.delivery_date) >= ? AND COALESCE(NULLIF(o.start_date,''), o.delivery_date) <= ?" + w + ' ORDER BY o.start_date').all(from, to);
}
function truckRows() {
  const x = DB();
  // 2026-12-21 (دليل السلوك): كان الاستعلام من غير alias «t» والـnoTest بيشاور على t.is_test → «no such column: t.is_test»
  // → الاستعلام بيرمي ويرجع [] → كل أرقام الشاشة صفر. الـalias بقى موجود.
  try { return x.db.prepare('SELECT t.code,t.status,t.tons,t.base_place,t.work_areas,t.type FROM trucks t WHERE 1=1' + x.noTest('trucks', 't')).all(); } catch (e) { return []; }
}
function busySet(from, to) {
  const x = DB();
  const busy = new Set();
  for (const o of opsRows(from, to)) {
    if (isCancelled(o) || !o.truck) continue;
    const a = day(o.start_date) || day(o.delivery_date), b = day(o.delivery_date) || day(o.start_date) || a;
    if (!a) continue;
    for (let d = a; d <= b && d <= to; d = addDays(d, 1)) busy.add(String(o.truck) + '|' + d);
  }
  let rs = [];
  try { rs = x.db.prepare("SELECT * FROM truck_reservations WHERE status <> 'ملغي' AND from_date <= ? AND to_date >= ?").all(to, from); } catch (e) { rs = []; }
  for (const r of rs) for (let d = day(r.from_date); d <= day(r.to_date) && d <= to; d = addDays(d, 1)) busy.add(String(r.truck) + '|' + d);
  return busy;
}
function truckFree(t, date, busy) {
  const c = cfg();
  if (String(t.status || '') !== c.available_truck_status) return false;
  return !busy.has(String(t.code) + '|' + date);
}
function routeMatches(t, origin) {
  const o = String(origin || '').trim(); if (!o) return true;
  const areas = String(t.work_areas || '') + ',' + String(t.base_place || '');
  return areas.split(/[,،;]/).map((s) => s.trim()).filter(Boolean).some((a) => a === o || a.includes(o) || o.includes(a));
}

// CAP-1 + CAP-2 + CAP-3 + CAP-4
function routes(month, date) {
  const c = cfg();
  const m = monthRange(month);
  const d = /^\d{4}-\d\d-\d\d$/.test(String(date || '')) ? String(date) : todayStr();
  const from = addDays(m.from, -(Math.max(1, c.history_weeks) * 7));
  const rows = opsRows(from, m.to).filter((o) => !isCancelled(o));
  const trucks = truckRows();
  const busy = busySet(d, addDays(d, Math.max(1, c.reserve_horizon_days)));
  const x = DB();
  let fc = [];
  try { fc = x.db.prepare('SELECT * FROM capacity_forecast WHERE period=?').all(m.month); } catch (e) { fc = []; }
  const fcMap = new Map(fc.map((r) => [String(r.route), r]));
  const histMap = new Map();
  for (const o of rows) {
    const k = routeKey(o);
    const e = histMap.get(k) || { ops: 0, tons: 0, origins: new Set() };
    e.ops++; e.tons += N(o.qty) || N(o.tons); if (o.from_place) e.origins.add(String(o.from_place));
    histMap.set(k, e);
  }
  const weeks = Math.max(1, Math.round(daysBetween(from, m.to) / 7));
  const weeksInMonth = Math.max(1, Math.round(m.days / 7));
  const keys = new Set([...histMap.keys(), ...fcMap.keys()]);
  const out = [...keys].map((k) => {
    const h = histMap.get(k) || { ops: 0, tons: 0, origins: new Set() };
    const origin = [...h.origins][0] || (k.split('→')[0] || '').trim();
    const matching = trucks.filter((t) => routeMatches(t, origin));
    const scope = matching.length ? 'منطقة الخط' : 'كل الأسطول';
    const pool = matching.length ? matching : trucks;
    const free = pool.filter((t) => truckFree(t, d, busy)).length;
    const avgWeek = h.ops / weeks;
    const f = fcMap.get(k);
    const expected = f ? N(f.expected) : Math.round(avgWeek * weeksInMonth * 10) / 10;
    const basis = f ? (f.basis || 'مسجّل') : 'متوسط آخر ' + c.history_weeks + ' أسبوع (' + (Math.round(avgWeek * 10) / 10) + ' نقلة/أسبوع)';
    return { route: k, origin, supply: free, pool: pool.length, scope, expected, basis, gap: Math.round((free - expected) * 10) / 10, history_ops: h.ops, tons_avg: weeks ? R2(h.tons / weeks) : 0 };
  }).sort((a, b) => a.gap - b.gap);
  const alerts = out.filter((r) => r.gap < 0 || r.supply < c.coverage_min_trucks).map((r) => ({
    level: r.supply === 0 ? 'bad' : (r.gap < 0 ? 'warn' : 'info'),
    route: r.route, supply: r.supply, expected: r.expected, gap: r.gap,
    text: r.supply === 0 ? 'مفيش عربية متاحة على خط ' + r.route + ' يوم ' + d : 'نقص تغطية على ' + r.route + ': متاح ' + r.supply + ' والمتوقع ' + r.expected
  }));
  // 3293: trucks_total من المصدر الواحد (fleetcount) — كان بيعدّ صفوف truckRows اللي بتتحمّل للشاشة
  return { month: m.month, date: d, available_total: trucks.filter((t) => truckFree(t, d, busy)).length, trucks_total: require('./fleetcount').counts(x.db).total, trucks_unknown: require('./fleetcount').counts(x.db).unknown_on_trips, routes: out, alerts, forecast_period: m.month };
}

// CAP-5
function allocation(month) {
  const m = monthRange(month);
  const rows = opsRows(m.from, m.to).filter((o) => !isCancelled(o));
  const byClient = new Map(), byRoute = new Map();
  let totalOps = 0, totalTons = 0, totalRev = 0;
  for (const o of rows) {
    const k = String(o.offer_client_name || o.client_name || o.offer_client || o.client || '—');   // 2026-12-21: العميل من العرض
    const e = byClient.get(k) || { client: k, code: String(o.offer_client || o.client || ''), ops: 0, tons: 0, revenue: 0, trucks: new Set(), routes: new Set() };
    e.ops++; e.tons += N(o.qty) || N(o.tons); e.revenue += N(o.client_price) || N(o.agreed_price) || N(o.c_amt);
    if (o.truck) e.trucks.add(String(o.truck)); e.routes.add(routeKey(o));
    byClient.set(k, e);
    const rk = routeKey(o); byRoute.set(rk, (byRoute.get(rk) || 0) + 1);
    totalOps++; totalTons += N(o.qty) || N(o.tons); totalRev += N(o.client_price) || N(o.agreed_price) || N(o.c_amt);
  }
  const clients = [...byClient.values()].map((e) => ({ client: e.client, code: e.code, ops: e.ops, tons: R2(e.tons), revenue: R2(e.revenue), trucks: e.trucks.size, routes: e.routes.size, ops_share: pct(e.ops, totalOps), tons_share: pct(e.tons, totalTons), revenue_share: pct(e.revenue, totalRev) })).sort((a, b) => b.ops - a.ops);
  const routesOut = [...byRoute.entries()].map(([k, n]) => ({ route: k, ops: n, share: pct(n, totalOps) })).sort((a, b) => b.ops - a.ops);
  const top = clients[0];
  return { month: m.month, totals: { ops: totalOps, tons: R2(totalTons), revenue: R2(totalRev), clients: clients.length, routes: routesOut.length }, clients, routes: routesOut, concentration: top ? top.ops_share : null };
}

// CAP-7
function resCode() {
  const x = DB();
  const r = x.db.prepare("SELECT code FROM truck_reservations WHERE code LIKE 'RS-%' ORDER BY CAST(substr(code,4) AS INTEGER) DESC LIMIT 1").get();
  const n = r ? parseInt(String(r.code).slice(3), 10) + 1 : 1;
  return 'RS-' + String(n).padStart(3, '0');
}
function reservations(from, to) {
  const x = DB();
  const a = day(from) || todayStr(), b = day(to) || addDays(a, 30);
  let rows = [];
  try { rows = x.db.prepare('SELECT * FROM truck_reservations WHERE from_date <= ? AND to_date >= ? ORDER BY from_date').all(b, a); } catch (e) { rows = []; }
  return { from: a, to: b, rows };
}
function reserve(b, u) {
  const x = DB();
  const truck = String(b.truck || '').trim();
  const from = day(b.from_date), to = day(b.to_date) || from;
  if (!truck) throw new Error('اختار العربية');
  if (!/^\d{4}-\d\d-\d\d$/.test(from)) throw new Error('تاريخ البداية غير صحيح');
  if (!/^\d{4}-\d\d-\d\d$/.test(to) || to < from) throw new Error('تاريخ النهاية لازم يكون بعد البداية');
  const c = cfg();
  const horizon = addDays(todayStr(), Math.max(1, c.reserve_horizon_days));
  if (from > horizon) throw new Error('الحجز المسبق متاح لحد ' + c.reserve_horizon_days + ' يوم قدام بس');
  const t = x.db.prepare('SELECT code,status FROM trucks WHERE code=?').get(truck);
  if (!t) throw new Error('العربية غير موجودة');
  const clash = x.db.prepare("SELECT code,from_date,to_date FROM truck_reservations WHERE truck=? AND status <> 'ملغي' AND from_date <= ? AND to_date >= ?").get(truck, to, from);
  if (clash) throw new Error('العربية محجوزة بالفعل (' + clash.code + ') من ' + clash.from_date + ' لـ ' + clash.to_date);
  const w = x.noTest('operations', 'o');
  const opClash = x.db.prepare("SELECT o.code FROM operations o WHERE o.truck=? AND COALESCE(o.status,'') <> 'ملغاة' AND o.start_date <= ? AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) >= ?" + w + ' LIMIT 1').get(truck, to, from);
  if (opClash) throw new Error('العربية عليها نقلة في الفترة دي (' + opClash.code + ')');
  const code = resCode();
  x.db.prepare('INSERT INTO truck_reservations(code,truck,route,from_date,to_date,operation,status,note,by,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, truck, String(b.route || '').slice(0, 160), from, to, String(b.operation || '').slice(0, 40), 'محجوز', String(b.note || '').slice(0, 500), (u && (u.username || u.name)) || '', new Date().toISOString(), new Date().toISOString());
  try { require('./db').audit((u && u.username) || 'system', 'reserve', 'trucks', truck, { code, from, to }); } catch (e) { }
  return { ok: true, code, truck, from, to };
}
function cancelReservation(code, u) {
  const x = DB();
  const r = x.db.prepare('SELECT * FROM truck_reservations WHERE code=?').get(code);
  if (!r) return null;
  x.db.prepare("UPDATE truck_reservations SET status='ملغي', updated_at=? WHERE code=?").run(new Date().toISOString(), code);
  try { require('./db').audit((u && u.username) || 'system', 'cancel_reservation', 'trucks', r.truck, { code }); } catch (e) { }
  return { ok: true, code, status: 'ملغي' };
}
function saveForecast(b, u) {
  const x = DB();
  const route = String(b.route || '').trim().slice(0, 160);
  const period = /^\d{4}-\d\d$/.test(String(b.period || '')) ? String(b.period) : monthRange(null).month;
  const expected = +b.expected;
  if (!route) throw new Error('اكتب الخط');
  if (!Number.isFinite(expected) || expected < 0) throw new Error('الطلب المتوقع لازم يكون رقم موجب');
  x.db.prepare('INSERT INTO capacity_forecast(route,period,expected,basis,note,by,at,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(route,period) DO UPDATE SET expected=excluded.expected, note=excluded.note, by=excluded.by, updated_at=excluded.updated_at')
    .run(route, period, expected, 'مسجّل', String(b.note || '').slice(0, 500), (u && (u.username || u.name)) || '', new Date().toISOString(), new Date().toISOString());
  return { ok: true, route, period, expected };
}

// CAP-8 — استخدام الأسطول (نفس حساب kpi.js محليًا عشان الموديول مستقل)
function fleet(month) {
  const m = monthRange(month);
  const rows = opsRows(m.from, m.to);
  const days = Math.max(1, daysBetween(m.from, m.to) + 1);
  const trucks = truckRows();
  const map = new Map(trucks.map((t) => [String(t.code), { code: t.code, status: t.status || '', tons: N(t.tons), base_place: t.base_place || '', type: t.type || '', busy: new Set(), trips: 0, revenue: 0, margin: 0 }]));
  for (const o of rows) {
    if (isCancelled(o) || !o.truck) continue;
    const k = String(o.truck); if (!map.has(k)) map.set(k, { code: k, status: '', tons: 0, base_place: '', type: '', busy: new Set(), trips: 0, revenue: 0, margin: 0 });
    const e = map.get(k); e.trips++;
    const rev = N(o.client_price) || N(o.agreed_price) || N(o.c_amt), cst = (o.supplier_price != null && o.supplier_price !== '' ? N(o.supplier_price) : (N(o.s_payable) || N(o.samt)));
    e.revenue += rev; e.margin += (o.margin != null && o.margin !== '' ? N(o.margin) : rev - cst);
    const a = day(o.start_date) || day(o.delivery_date), b = day(o.delivery_date) || day(o.start_date) || a;
    if (!a) continue;
    for (let d = a; d <= b && d <= m.to; d = addDays(d, 1)) if (d >= m.from) e.busy.add(d);
  }
  const list = [...map.values()].map((e) => ({ code: e.code, status: e.status, tons: e.tons, base_place: e.base_place, type: e.type, trips: e.trips, busy_days: e.busy.size, days, pct: pct(e.busy.size, days), revenue: R2(e.revenue), margin: R2(e.margin), margin_pct: pct(e.margin, e.revenue) })).sort((a, b) => (b.pct || 0) - (a.pct || 0));
  const used = list.filter((r) => r.trips > 0), idle = list.filter((r) => r.trips === 0);
  const byType = new Map();
  for (const r of list) { const k = r.type || '—'; const e = byType.get(k) || { type: k, trucks: 0, trips: 0, busy_days: 0, revenue: 0 }; e.trucks++; e.trips += r.trips; e.busy_days += r.busy_days; e.revenue += r.revenue; byType.set(k, e); }
  return { month: m.month, days, trucks: list.length, used: used.length, idle_count: idle.length, pct: pct(used.reduce((a, r) => a + r.busy_days, 0), used.length * days), rows: list, idle: idle.slice(0, 50), by_type: [...byType.values()].map((e) => Object.assign({}, e, { revenue: R2(e.revenue), pct: pct(e.busy_days, e.trucks * days) })) };
}

// ---------------------------------------------------------------- المسارات
const READ_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
function isReader(u) {
  if (!u) return false;
  if (READ_ROLES.includes(u.role)) return true;
  try { return ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr', 'partner_owner'].includes(require('./roles').fullRole(u)); } catch (e) { return false; }
}
const isBoss = (u) => !!u && (u.role === 'admin' || u.role === 'executive');

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad } = ctx;
  if (p[0] !== 'capacity') return false;
  if (!isReader(u)) throw forbid('الطاقة الاستيعابية للإدارة والأقسام المسؤولة بس');
  const q = url.searchParams;
  const guard = (fn) => { try { return fn(); } catch (e) { throw bad(e.message || 'خطأ'); } };
  if (method === 'GET' && p.length === 1) { const r = routes(q.get('month'), q.get('date')); send(res, 200, { month: r.month, date: r.date, available_total: r.available_total, trucks_total: r.trucks_total, alerts: r.alerts, routes: r.routes.slice(0, 50), allocation: allocation(q.get('month')).totals }); return true; }
  if (method === 'GET' && p[1] === 'routes') { send(res, 200, routes(q.get('month'), q.get('date'))); return true; }
  if (method === 'GET' && p[1] === 'allocation') { send(res, 200, allocation(q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'forecast') { const m = monthRange(q.get('period') || q.get('month')); send(res, 200, { period: m.month, rows: DB().db.prepare('SELECT * FROM capacity_forecast WHERE period=? ORDER BY route').all(m.month) }); return true; }
  if (method === 'POST' && p[1] === 'forecast') { const b = await readBody(req); send(res, 200, guard(() => saveForecast(b, u))); return true; }
  if (method === 'GET' && p[1] === 'reservations') { send(res, 200, reservations(q.get('from'), q.get('to'))); return true; }
  if (method === 'POST' && p[1] === 'reservations' && !p[2]) { const b = await readBody(req); send(res, 200, guard(() => reserve(b, u))); return true; }
  if (method === 'POST' && p[1] === 'reservations' && p[2]) { if (!isBoss(u)) throw forbid('إلغاء الحجز للإدارة'); const r = cancelReservation(p[2], u); if (!r) throw bad('الحجز غير موجود'); send(res, 200, r); return true; }
  if (method === 'GET' && p[1] === 'fleet') { send(res, 200, fleet(q.get('month'))); return true; }
  return false;
}

module.exports = { setDb, ensure, routes, allocation, reservations, reserve, cancelReservation, saveForecast, fleet, route };
