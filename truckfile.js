'use strict';
// truckfile.js — بند ٣٨٣: اكتمال ملف العربية ١٠٠٪ (مالك · سواق تابع للناقل · ترخيص · بيانات العربية · وثيقة).
// الحقول موجودة في الشجرة ومتفرقة (meta.js + compute تنبيهات التراخيص)؛ الناقص كان **فحص اكتمال واحد** يقول
// بالظبط إيه الناقص على كل عربية ونسبته. الفحص قراءة فقط — مفيش أي تعديل على الشاحنة.
const D = require('./db');
const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
const today = () => { try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } };

// سواق مربوط بالعربية (جدول الروابط) أو مسند عليها في نقلة جارية
function driverOf(code) {
  try { const r = D.db.prepare("SELECT driver FROM driver_links WHERE truck=? AND status='active' LIMIT 1").get(String(code)); if (r && r.driver) return String(r.driver); } catch (e) {}
  try { const r = D.db.prepare("SELECT driver FROM operations WHERE truck=? AND COALESCE(driver,'')<>'' AND status IN ('جاري التنفيذ','تم التحميل','في الطريق') ORDER BY id DESC LIMIT 1").get(String(code)); if (r && r.driver) return String(r.driver); } catch (e) {}
  return '';
}
function docsOf(code) {
  try { return D.db.prepare("SELECT COUNT(*) n FROM attachments WHERE entity='trucks' AND ref_code=?").get(String(code)).n; } catch (e) { return 0; }
}
function licenseOk(t) {
  const exp = String(t.license_exp || t.lic_exp || '').slice(0, 10);
  if (exp) return exp >= today();
  const st = String(t.license_status || '');
  if (st) return st !== 'منتهي' && st !== 'منتهية';
  return !!String(t.license_no || t.plate || '').trim();   // مفيش بيانات ترخيص مسجلة ⇒ اللوحة مش كفاية
}

// قايمة المتطلبات — مصدر واحد للفحص والشاشة
const REQS = [
  { key: 'owner', label: 'مالك مسجّل', test: (t) => !!(t.supplier || t.owner1) },
  { key: 'driver', label: 'سواق تابع للناقل', test: (t) => !!driverOf(t.code) },
  { key: 'license', label: 'ترخيص ساري', test: (t) => licenseOk(t) },
  { key: 'type', label: 'نوع الشاحنة', test: (t) => !!String(t.type || '').trim() },
  { key: 'capacity', label: 'حمولة مقدرة (طن)', test: (t) => N(t.rated_capacity_ton) > 0 },
  { key: 'doc', label: 'وثيقة مرفوعة (ترخيص/تأمين)', test: (t) => docsOf(t.code) > 0 },
];

function check(truck) {
  const t = typeof truck === 'string' ? (D.db.prepare('SELECT * FROM trucks WHERE code=?').get(truck) || null) : truck;
  if (!t) return { code: typeof truck === 'string' ? truck : '', ok: false, pct: 0, missing: ['العربية غير موجودة'], rows: [] };
  const rows = REQS.map((r) => { let ok = false; try { ok = !!r.test(t); } catch (e) { ok = false; } return { key: r.key, label: r.label, ok }; });
  const done = rows.filter((x) => x.ok).length;
  const pct = Math.round(done / rows.length * 1000) / 10;
  return { code: t.code, plate: t.plate || '', supplier: t.supplier || t.owner1 || '', driver: driverOf(t.code), ok: done === rows.length, done, total: rows.length, pct, missing: rows.filter((x) => !x.ok).map((x) => x.label), rows };
}

// كل العربيات: المكتملة والناقصة
function all(opts) {
  const o = opts || {};
  let trucks = [];
  try { trucks = D.db.prepare('SELECT * FROM trucks' + (o.include_test ? '' : " WHERE CAST(COALESCE(is_test,0) AS REAL)=0") + ' ORDER BY code').all(); } catch (e) { trucks = []; }
  const rows = trucks.map((t) => check(t));
  const incomplete = rows.filter((r) => !r.ok);
  return { total: rows.length, complete: rows.length - incomplete.length, incomplete: incomplete.length, complete_pct: rows.length ? Math.round((rows.length - incomplete.length) / rows.length * 1000) / 10 : 0, rows: o.only_incomplete ? incomplete : rows };
}

async function route({ req, res, p, method, u, send, forbid, bad, nf }) {
  if (p[0] !== 'truck-file') return false;
  const role = String((u && u.role) || '');
  if (!require('./roles').roleIn(u, ['admin', 'executive', 'data', 'fleet_mgr', 'operations', 'ops_mgr'])) throw forbid('فحص ملف العربية للأسطول والتشغيل والإدارة.');
  if (method === 'GET' && !p[1]) {
    const q = String((new URL(req.url, 'https://x')).searchParams.get('only') || '');
    send(res, 200, all({ only_incomplete: q === 'incomplete' }));
    return true;
  }
  if (method === 'GET' && p[1]) { const r = check(decodeURIComponent(p[1])); if (!r.rows.length) throw nf('العربية غير موجودة'); send(res, 200, r); return true; }
  throw nf();
}

module.exports = { REQS, check, all, driverOf, docsOf, licenseOk, route };
