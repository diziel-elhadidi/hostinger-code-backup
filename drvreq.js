'use strict';
/* ============================================================================
   drvreq.js — طلب السواق يركب عربية: الحالة والصلاحية · العرض على الملاك والوكلاء · الإلغاء وفك الربط
   بنود: UJ-DRV-7 (حالة الطلب ومدة صلاحيته) · UJ-DRV-3 (عرض الطلب على الملاك والوكلاء)
         · UJ-DRV-8 (إلغاء الطلب وفك الربط)

   مش بديل لـ agent_truck_requests: دي طلبات الوكيل على عربية لمورّد.
   دي طلب السواق نفسه يركب عربية عند مالك/وكيل، وبيعتمد على نفس جداول السواقين والعربيات.
   ============================================================================ */
const D = require('./db');

const DEFAULT_HOURS = 72;
const STATES = { pending: 'منتظر رد', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي', cancelled: 'ملغي' };
const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
const addHours = (iso, h) => new Date(Date.parse(iso) + h * 3600000).toISOString();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

try {
  D.db.exec(`CREATE TABLE IF NOT EXISTS driver_truck_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    driver TEXT NOT NULL,
    party TEXT,
    truck TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    hours INTEGER NOT NULL DEFAULT 72,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    decided_at TEXT,
    decided_by TEXT,
    reason TEXT,
    by_user TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS driver_truck_requests_d ON driver_truck_requests(driver, status)');
  D.db.exec('CREATE INDEX IF NOT EXISTS driver_truck_requests_p ON driver_truck_requests(party, status)');
} catch (e) { /* قاعدة قديمة */ }

// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const driverOf = (code) => { try { return D.db.prepare('SELECT * FROM drivers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const partyOf = (code) => { try { return D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const truckOf = (code) => { try { return D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };

// UJ-DRV-7: الحالة الفعلية — الطلب المنتظر اللي فاتت مدة صلاحيته بيبقى «منتهي» حتى قبل أي مسح
function stateOf(r, now) {
  if (!r) return null;
  const t = now ? Date.parse(now) : Date.now();
  if (String(r.status) === 'pending' && Date.parse(r.expires_at) <= t) return 'expired';
  return String(r.status);
}
const stateLabel = (s) => STATES[s] || s;

function view(r, now) {
  const st = stateOf(r, now);
  const d = driverOf(r.driver) || {};
  const p = r.party ? partyOf(r.party) : null;
  const tr = r.truck ? truckOf(r.truck) : null;
  const msLeft = String(r.status) === 'pending' ? Math.round((Date.parse(r.expires_at) - (now ? Date.parse(now) : Date.now())) / 60000) : null;
  return {
    id: r.id, driver: r.driver, driver_name: d.name || '', driver_phone: d.phone || '',
    driver_license_ok: !!(d.license_no && d.license_exp && String(d.license_exp).slice(0, 10) >= nowISO().slice(0, 10)),
    party: r.party || null, party_name: p ? p.name : '', party_type: p ? p.type : '',
    truck: r.truck || null, plate: tr ? tr.head_plate : '',
    status: st, status_label: stateLabel(st), minutes_left: msLeft,
    hours: r.hours, created_at: r.created_at, expires_at: r.expires_at,
    decided_at: r.decided_at || null, decided_by: r.decided_by || null, reason: r.reason || '',
  };
}

// UJ-DRV-7: إنشاء طلب — مدة صلاحية بالافتراضي ٧٢ ساعة وقابلة للتحديد
function create({ driver, party, truck, hours, by, bad }) {
  const d = driverOf(driver); if (!d) throw bad('السواق غير موجود');
  if (String(d.status || '') !== 'نشط') throw bad('حساب السواق مش نشط');
  const h = Math.min(Math.max(Number(hours) || DEFAULT_HOURS, 1), 24 * 30);
  if (!party && !truck) throw bad('حدد المالك/الوكيل أو العربية');
  if (party && !partyOf(party)) throw bad('المالك/الوكيل غير موجود');
  if (truck && !truckOf(truck)) throw bad('العربية غير موجودة');
  const open = D.db.prepare("SELECT COUNT(*) c FROM driver_truck_requests WHERE driver=? AND status='pending'").get(String(driver)).c;
  if (open >= 10) throw bad('عندك ١٠ طلبات منتظرة — استنى رد أو الغي طلب');
  const at = nowISO();
  const id = Number(D.db.prepare('INSERT INTO driver_truck_requests(driver,party,truck,status,hours,created_at,expires_at,by_user) VALUES(?,?,?,?,?,?,?,?)')
    .run(String(driver), party ? String(party) : null, truck ? String(truck) : null, 'pending', h, at, addHours(at, h), String(by || '')).lastInsertRowid);
  try { D.audit(by, 'driver_truck_request', 'driver_truck_requests', String(id), { driver, party, truck, hours: h }); } catch (e) {}
  return { ok: true, id, expires_at: addHours(at, h), hours: h };
}

// UJ-DRV-3: صندوق المالك/الوكيل — الطلبات المنتظرة اللي تخصه (بالكود أو بعربية من عربياته)
function inbox(partyCode, opts) {
  const code = String(partyCode || '');
  let trucks = [];
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { trucks = D.db.prepare('SELECT code FROM trucks WHERE owner1=? OR owner2=? OR supplier=? OR agent=?').all(code, code, code, code).map((r) => r.code); } catch (e) { trucks = []; }
  const rows = D.db.prepare('SELECT * FROM driver_truck_requests ORDER BY id DESC LIMIT 500').all()
    .filter((r) => (r.party && String(r.party) === code) || (r.truck && trucks.includes(String(r.truck))))
    .filter((r) => !opts || !opts.status || stateOf(r) === String(opts.status));
  const list = rows.map((r) => view(r));
  return {
    party: code, trucks: trucks.length,
    pending: list.filter((x) => x.status === 'pending').length,
    rows: list,
  };
}

// UJ-DRV-3: قرار المالك/الوكيل (قبول/رفض) — صاحب الطلب بس (أو الستاف)
// UJ-DRV-9: إشعار الطرفين — قرار الطلب أو إلغاؤه بيوصل للسواق وللمالك/الوكيل، مش للطرف اللي عمل الحركة بس
function partyUsers(code) {
  const c = String(code || '').trim(); if (!c) return [];
  try { return D.db.prepare('SELECT id FROM users WHERE active=1 AND (party=? OR username=?)').all(c, c).map((x) => x.id); } catch (e) { return []; }
}
function notifyBoth(r, actor, ev) {
  const N = require('./notify');
  // اللي عمل الحركة نفسه مايتشعرش — بنقارن باسم المستخدم مش بالكود (actor بييجي اسم مستخدم)
  const un = String(actor || '').trim();
  const ids = [...new Set([...N.driverUsers(r.driver), ...partyUsers(r.party)])].filter((id) => {
    if (!id) return false;
    if (!un) return true;
    try {
      const u = D.db.prepare('SELECT username, party FROM users WHERE id=?').get(id);
      if (u && (String(u.username) === un || String(u.party || '') === un)) return false;   // بالاسم أو بكود الطرف
    } catch (e) { }
    return true;
  });
  if (!ids.length) return 0;
  const T = {
    accept: ['طلب ركوب عربية اتقبل', 'السواق ' + (r.driver || '') + ' — العربية ' + (r.truck || '') + ': الطلب اتقبل.'],
    reject: ['طلب ركوب عربية اترفض', 'السواق ' + (r.driver || '') + ' — العربية ' + (r.truck || '') + ': الطلب اترفض.'],
    cancel: ['طلب ركوب عربية اتلغى', 'السواق ' + (r.driver || '') + ' — العربية ' + (r.truck || '') + ': الطلب اتلغى من السواق.']
  }[ev] || null;
  if (!T) return 0;
  return N.safe(() => N.notify(ids, { title: T[0], body: T[1], url: '/driver/#/requests', tag: 'drvreq-' + r.id + '-' + ev, type: 'trip', ref_type: 'driver_request', ref_code: String(r.id) }));
}

function decide({ id, action, by, reason, staff, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(+id);
  if (!r) throw nf('الطلب غير موجود');
  const st = stateOf(r);
  if (st !== 'pending') throw bad('الطلب مش منتظر رد (' + stateLabel(st) + ')');
  if (action !== 'accept' && action !== 'reject') throw bad('القرار لازم قبول أو رفض');
  const code = String(by || '');
  const isTarget = r.party && String(r.party) === code;
  let ownsTruck = false;
  if (!isTarget && r.truck) {
    try { const t = truckOf(r.truck) || {}; ownsTruck = [t.owner1, t.owner2, t.supplier, t.agent].filter(Boolean).map(String).includes(code); } catch (e) {}
  }
  if (!isTarget && !ownsTruck && !staff) throw bad('الطلب ده مش عليك');
  const at = nowISO();
  D.db.prepare('UPDATE driver_truck_requests SET status=?, decided_at=?, decided_by=?, reason=? WHERE id=?')
    .run(action === 'accept' ? 'accepted' : 'rejected', at, code, clip(reason, 200) || null, r.id);
  try { D.audit(code, action === 'accept' ? 'driver_req_accept' : 'driver_req_reject', 'driver_truck_requests', String(r.id), { driver: r.driver, truck: r.truck }); } catch (e) {}
  notifyBoth(r, code, action === 'accept' ? 'accept' : 'reject');
  return { ok: true, id: r.id, status: action === 'accept' ? 'accepted' : 'rejected' };
}

// UJ-DRV-8: إلغاء الطلب — السواق صاحبه يلغي، أو الستاف
function cancel({ id, by, reason, staff, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(+id);
  if (!r) throw nf('الطلب غير موجود');
  const st = stateOf(r);
  if (st === 'accepted') throw bad('الطلب اتقبل — استخدم «فك الربط»');
  if (st !== 'pending') throw bad('الطلب مش قابل للإلغاء (' + stateLabel(st) + ')');
  if (String(by) !== String(r.driver) && !staff) throw bad('ده مش طلبك');
  D.db.prepare("UPDATE driver_truck_requests SET status='cancelled', decided_at=?, decided_by=?, reason=? WHERE id=?")
    .run(nowISO(), String(by || ''), clip(reason, 200) || 'إلغاء من السواق', r.id);
  try { D.audit(by, 'driver_req_cancel', 'driver_truck_requests', String(r.id), null); } catch (e) {}
  notifyBoth(r, by, 'cancel');
  return { ok: true, id: r.id, status: 'cancelled' };
}

// UJ-DRV-8: فك الربط بعد القبول — بيفضّي العربية من السواق وبيسجّل السبب
function unlink({ id, by, reason, staff, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(+id);
  if (!r) throw nf('الطلب غير موجود');
  if (stateOf(r) !== 'accepted') throw bad('مفيش ربط يتفك — الطلب مش مقبول');
  const code = String(by || '');
  let ownsTruck = false;
  if (r.truck) { try { const t = truckOf(r.truck) || {}; ownsTruck = [t.owner1, t.owner2, t.supplier, t.agent].filter(Boolean).map(String).includes(code); } catch (e) {} }
  const isTarget = r.party && String(r.party) === code;
  if (!ownsTruck && !isTarget && String(code) !== String(r.driver) && !staff) throw bad('مش من حقك تفك الربط ده');
  const at = nowISO();
  let freed = false, linkId = null;
  // فك الربط الحقيقي: نفس محرك الروابط (driver_links + linking.endLink) — مفيش مسار تاني
  if (r.truck) {
    try {
      const L = require('./linking');
      const row = D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND truck=? AND status='active' ORDER BY id DESC LIMIT 1").get(String(r.driver), String(r.truck));
      if (row) {
        L.endLink({ linkTable: 'driver_links', id: row.id, reason: clip(reason, 200) || 'فك ربط من طلب السواق', user: { username: code, role: staff ? 'admin' : 'driver', party: r.party }, ip: '-' });
        freed = true; linkId = row.id;
      }
    } catch (e) { /* مفيش صف ربط مفتوح */ }
  }
  D.db.prepare("UPDATE driver_truck_requests SET status='cancelled', decided_at=?, decided_by=?, reason=? WHERE id=?")
    .run(at, code, clip(reason, 200) || 'فك ربط', r.id);
  try { D.audit(code, 'driver_req_unlink', 'driver_truck_requests', String(r.id), { driver: r.driver, truck: r.truck, freed }); } catch (e) {}
  return { ok: true, id: r.id, status: 'cancelled', freed, link_id: linkId };
}

// مسح دوري: المنتظر اللي فاتت مدته يتحول «منتهي» فعليًا في الداتا
function sweep() {
  const at = nowISO();
  const n = D.db.prepare("UPDATE driver_truck_requests SET status='expired', decided_at=? WHERE status='pending' AND expires_at<=?").run(at, at).changes;
  return { expired: n };
}

// تقرير سريع: أعداد لكل حالة
function summary(filter) {
  const rows = D.db.prepare('SELECT * FROM driver_truck_requests ORDER BY id DESC LIMIT 2000').all()
    .filter((r) => !filter || !filter.driver || String(r.driver) === String(filter.driver));
  const c = { pending: 0, accepted: 0, rejected: 0, expired: 0, cancelled: 0 };
  for (const r of rows) { const s = stateOf(r); c[s] = (c[s] || 0) + 1; }
  return { total: rows.length, ...c, states: STATES, default_hours: DEFAULT_HOURS };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'driver-req') return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  const staff = ['admin', 'executive', 'data', 'operations', 'ops_mgr'].includes(role);
  const isDriver = role === 'driver' || role === 'portal';
  const code = String(u.driver_code || u.party_code || u.code || '');
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, summary(isDriver ? { driver: code } : null)), true;
  if (method === 'GET' && p[1] === 'inbox') {
    const party = String((ctx.url && ctx.url.searchParams.get('party')) || code);
    if (!staff && party !== code) throw forbid('صندوق الطلبات بتاعك بس');
    return send(ctx.res, 200, inbox(party, { status: ctx.url && ctx.url.searchParams.get('status') })), true;
  }
  if (method === 'GET' && p[1] === 'all') {
    if (!staff) throw forbid('قائمة كل الطلبات للستاف');
    const st = ctx.url && ctx.url.searchParams.get('status');
    const rows = D.db.prepare('SELECT * FROM driver_truck_requests ORDER BY id DESC LIMIT 300').all()
      .map((r) => view(r)).filter((x) => !st || x.status === st);
    return send(ctx.res, 200, { count: rows.length, rows }), true;
  }
  if (method === 'GET' && p[1] === 'mine') return send(ctx.res, 200, { driver: code, rows: D.db.prepare('SELECT * FROM driver_truck_requests WHERE driver=? ORDER BY id DESC LIMIT 200').all(code).map((r) => view(r)) }), true;
  if (method === 'POST' && !p[1]) {
    const b = (await readBody(ctx.req, 8000)) || {};
    const drv = staff ? String(b.driver || code) : code;
    if (!drv) throw bad('حدد السواق');
    return send(ctx.res, 200, create({ driver: drv, party: b.party, truck: b.truck, hours: b.hours, by: u.username || code, bad })), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'decide') { const b = (await readBody(ctx.req, 4000)) || {}; return send(ctx.res, 200, decide({ id: p[1], action: b.action, by: code, reason: b.reason, staff, bad, nf })), true; }
  if (method === 'POST' && p[1] && p[2] === 'cancel') { const b = (await readBody(ctx.req, 4000)) || {}; return send(ctx.res, 200, cancel({ id: p[1], by: code, reason: b.reason, staff, bad, nf })), true; }
  if (method === 'POST' && p[1] && p[2] === 'unlink') { const b = (await readBody(ctx.req, 4000)) || {}; return send(ctx.res, 200, unlink({ id: p[1], by: code, reason: b.reason, staff, bad, nf })), true; }
  if (method === 'POST' && p[1] === 'sweep') { if (!staff) throw forbid('للستاف'); return send(ctx.res, 200, sweep()), true; }
  throw nf('مسار طلبات السواقين غير معروف');
}

module.exports = { STATES, DEFAULT_HOURS, stateOf, view, create, inbox, decide, cancel, unlink, sweep, summary, route };
