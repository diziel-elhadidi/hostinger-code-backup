'use strict';
const SK = require('./statuskeys');   // APPROVAL-KEYED-ON-FREE-TEXT (١ يناير ٢٠٢٧): «موافق»/«موافق عليه» = «معتمد»
// بيانات ناقصة (2026-12-14 — قرار محمد عبر Main): قائمة السائقين والمركبات الذين توقف تصريح الدخول بسببهم،
// وقصد كل واحد ما ينقصه بالضبط. قراءة فقط — لا أي كتابة على أي جدول.
const D = require('./db'); const K = require('./compute');
const FR = require('./faceref');   // FACE-REF-DEAD-READERS
const NO_STAFF = ['portal', 'driver', 'applicant', 'agent'];
const ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'fleet_mgr', 'data', 'acc_mgr', 'accountant'];
const today = require('./cairoday').todayISO;   // PL-575: تاريخ القاهرة مش UTC
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim().slice(0, 10));
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 80);
const TEST = (r) => !!(r && require('./db').isTestVal(r.is_test));

function build(c) {
  const t = today();
  const ops = (c.R.operations || []).filter((o) => !TEST(o) && String(o.status || '') !== 'ملغاة');
  const drvTrips = new Map(), trkTrips = new Map();
  for (const o of ops) {
    if (o.driver) drvTrips.set(o.driver, (drvTrips.get(o.driver) || 0) + 1);
    if (o.truck) trkTrips.set(o.truck, (trkTrips.get(o.truck) || 0) + 1);
  }
  const drivers = [];
  for (const [code, trips] of drvTrips) {
    const d = c.maps.drv.get(code); if (!d || TEST(d)) continue;
    const miss = [];
    const dl = String(d.license_exp || '').slice(0, 10);
    if (!isDate(dl) || dl < t) miss.push({ key: 'license', label: 'رخصة منتهية/غير مسجَّلة' });
    const nid = String(d.national_id || '').replace(/\s/g, '');
    if (!/^\d{14}$/.test(nid)) miss.push({ key: 'nid', label: 'الرقم القومي غير مسجل' });
    // FACE-REF-DEAD-READERS (٢٥ ديسمبر ٢٠٢٦): مرجع لمستند محذوف = «لا صورة وجه معتمدة» زي اللي مالوش صورة
    if (!String(d.face_ref_doc || '').trim() || !String(d.face_ref_approved || '').trim() || !FR.alive(d.face_ref_doc)) miss.push({ key: 'face', label: 'لا صورة وجه معتمدة' });
    if (String(d.status || '').trim() === 'غير نشط') miss.push({ key: 'account', label: 'حساب موقوف' });
    if (d.approval && !SK.isApproved(d.approval)) miss.push({ key: 'approval', label: 'بيانات غير معتمدة' });
    if (miss.length) drivers.push({ code, name: d.name || '', phone: d.phone || '', license_exp: d.license_exp || null, national_id: nid ? ('••••••••••' + nid.slice(-4)) : null, trips, missing: miss.map((m) => m.key), missing_labels: miss.map((m) => m.label) });
  }
  const trucks = [];
  for (const [code, trips] of trkTrips) {
    const k = c.maps.trk.get(code); if (!k || TEST(k)) continue;
    const miss = [];
    const he = String(k.head_exp || '').slice(0, 10);
    if (!isDate(he) || he < t) miss.push({ key: 'truck_license', label: 'ترخيص المركبة منتهٍ/غير مسجَّل' });
    if (k.approval && !SK.isApproved(k.approval)) miss.push({ key: 'approval', label: 'بيانات غير معتمدة' });
    if (miss.length) trucks.push({ code, plate: k.head_plate || '', type: k.type || '', head_exp: k.head_exp || null, trips, missing: miss.map((m) => m.key), missing_labels: miss.map((m) => m.label) });
  }
  drivers.sort((a, b) => b.trips - a.trips || a.code.localeCompare(b.code));
  trucks.sort((a, b) => b.trips - a.trips || a.code.localeCompare(b.code));
  const cnt = (arr, k) => arr.filter((x) => x.missing.includes(k)).length;
  return {
    drivers, trucks,
    counts: {
      drivers: drivers.length, trucks: trucks.length,
      driver_license: cnt(drivers, 'license'), driver_nid: cnt(drivers, 'nid'), driver_face: cnt(drivers, 'face'), driver_account: cnt(drivers, 'account'),
      truck_license: cnt(trucks, 'truck_license'),
      drivers_no_approval: (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM drivers WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND (approval IS NULL OR approval='')").get().c; } catch (e) { return 0; } })(),
      trucks_no_approval: (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM trucks WHERE CAST(COALESCE(is_test,0) AS REAL)=0 AND (approval IS NULL OR approval='')").get().c; } catch (e) { return 0; } })(),
      trips_blocked: ops.filter((o) => {
        const d = o.driver ? c.maps.drv.get(o.driver) : null; const k = o.truck ? c.maps.trk.get(o.truck) : null;
        const badD = !o.driver || !d || !isDate(String(d.license_exp || '').slice(0, 10)) || String(d.license_exp).slice(0, 10) < t || !/^\d{14}$/.test(String(d.national_id || '').replace(/\s/g, ''));
        const badT = !o.truck || !k || !isDate(String(k.head_exp || '').slice(0, 10)) || String(k.head_exp).slice(0, 10) < t;
        return badD || badT;
      }).length,
      trips_total: ops.length,
    },
  };
}

async function route({ req, res, p, method, send, forbid, u }) {
  if (p[0] !== 'data-gaps') return false;
  if (!u || NO_STAFF.includes(String(u.role || ''))) throw forbid('شاشة بيانات ناقصة لفريق العمل فقط');
  if (method !== 'GET') return false;
  const q = new URL(req.url, 'http://x').searchParams;
  const kind = clip(q.get('kind'), 10) || 'all';
  const miss = clip(q.get('missing'), 40);
  const text = clip(q.get('q'), 40).toLowerCase();
  const all = build(K.computeAll());
  let drivers = all.drivers, trucks = all.trucks;
  if (miss) { drivers = drivers.filter((d) => d.missing.includes(miss)); trucks = trucks.filter((t) => t.missing.includes(miss)); }
  if (text) { drivers = drivers.filter((d) => (d.code + ' ' + d.name + ' ' + d.phone).toLowerCase().includes(text)); trucks = trucks.filter((t) => (t.code + ' ' + t.plate + ' ' + t.type).toLowerCase().includes(text)); }
  const page = Math.max(0, Math.min(50, parseInt(q.get('page') || '0', 10) || 0));
  const LIM = 200;
  return send(res, 200, {
    counts: all.counts,
    drivers: kind === 'trucks' ? [] : drivers.slice(page * LIM, page * LIM + LIM),
    trucks: kind === 'drivers' ? [] : trucks.slice(page * LIM, page * LIM + LIM),
    shown: { drivers: kind === 'trucks' ? 0 : drivers.length, trucks: kind === 'drivers' ? 0 : trucks.length },
    filters: { missing: ['license', 'nid', 'face', 'truck_license', 'account'], labels: { license: 'رخصة سائق', nid: 'رقم قومي', face: 'صورة وجه', truck_license: 'ترخيص شاحنة', account: 'حساب موقوف' } },
    roles_ok: ROLES.includes(String(u.role || '')),
  }), true;
}
module.exports = { route, build };
