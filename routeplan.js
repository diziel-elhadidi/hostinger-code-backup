'use strict';
// routeplan.js — DEF-207: المسار المخطط مقابل الفعلي.
//   «المخطط» = الخط بين نقطة التحميل ونقطة التفريغ المسجّلتين على النقلة (places / client_places).
//     مفيش في النظام مسار طرق مخطط ولا waypoints محفوظة ولا خدمة توجيه — فالخط المستقيم هو المرجع المتاح،
//     وده بيتقال في الرد نفسه (planned_kind = 'straight') عشان محدش يقرا الرقم على إنه مسار طرق.
//   «الفعلي» = نقاط track_points اللي السواق بيبعتها.
//   الانحراف = أقصى بُعد لنقطة فعلية عن الخط المخطط (cross-track)، وعدد النقاط اللي عدّت الحد.
//   مفيش بيانات كافية ⇒ الحقول بترجع null مع سبب (insufficient) — مش صفر مضلّل.
const D = require('./db');
const R = 6371.0088;
const rad = (d) => (Number(d) * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

function km(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
function bearing(a, b) {
  const dLng = rad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLng);
  return Math.atan2(y, x);
}
const valid = (p) => !!(p && isFinite(Number(p.lat)) && isFinite(Number(p.lng)));

// مكان بالاسم من places ثم client_places — نفس ترتيب pubtrack
function placeOf(name) {
  const n = String(name || '').trim(); if (!n) return null;
  for (const q of ['SELECT lat,lng FROM places WHERE name=? LIMIT 1', 'SELECT lat,lng FROM client_places WHERE name=? LIMIT 1']) {
    try {
      const r = D.db.prepare(q).get(n);
      if (r && valid(r)) return { lat: Number(r.lat), lng: Number(r.lng) };
    } catch (e) { if (!/no such table/i.test(String(e.message))) throw e; }
  }
  return null;
}

// الخطة: نقطتين + الطول المستقيم
function plan(from, to) {
  if (!valid(from) || !valid(to)) return { from: valid(from) ? from : null, to: valid(to) ? to : null, straight_km: null, planned_kind: 'straight', insufficient: 'missing_place' };
  return { from, to, straight_km: Math.round(km(from, to) * 10) / 10, planned_kind: 'straight' };
}

// طول المسار الفعلي بنقاطه بالترتيب
function actualKm(points) {
  const pts = (points || []).filter(valid);
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += km(pts[i - 1], pts[i]);
  return Math.round(sum * 10) / 10;
}

// بُعد نقطة عن الخط A→B: cross-track، ولو النقطة بره امتداد القطعة بناخد أقرب طرف
function crossTrackKm(p, a, b) {
  if (!valid(p) || !valid(a) || !valid(b)) return null;
  const d13 = km(a, p) / R;                    // زاوية
  if (!(d13 > 0)) return 0;
  let dth = bearing(a, b) - bearing(a, p);
  while (dth > Math.PI) dth -= 2 * Math.PI;
  while (dth < -Math.PI) dth += 2 * Math.PI;
  const dxt = Math.asin(Math.max(-1, Math.min(1, Math.sin(d13) * Math.sin(dth)))) * R;
  const dat = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(dxt / R)))) * R;
  const ab = km(a, b);
  if (dat < 0) return Math.abs(dxt);
  if (dat > ab) return km(p, b);               // بعد نهاية القطعة ⇒ المسافة للطرف
  return Math.abs(dxt);
}

// الانحراف: أقصى/متوسط بُعد، وعدد النقاط اللي عدّت الحد
function deviation(points, from, to, thresholdKm) {
  const th = Number(thresholdKm) > 0 ? Number(thresholdKm) : 10;
  const pts = (points || []).filter(valid);
  if (!pts.length || !valid(from) || !valid(to)) return { max_km: null, avg_km: null, off_points: null, share: null, threshold_km: th, insufficient: !pts.length ? 'no_points' : 'missing_place' };
  const ds = pts.map((p) => crossTrackKm(p, from, to)).filter((x) => x != null);
  if (!ds.length) return { max_km: null, avg_km: null, off_points: null, share: null, threshold_km: th, insufficient: 'no_points' };
  const max = Math.max(...ds), avg = ds.reduce((a, b) => a + b, 0) / ds.length;
  const off = ds.filter((d) => d > th).length;
  return { max_km: Math.round(max * 10) / 10, avg_km: Math.round(avg * 10) / 10, off_points: off, share: Math.round((off / ds.length) * 1000) / 10, threshold_km: th, insufficient: null };
}

// أسماء نقطتي التحميل/التفريغ: النقلة ممكن تحمل الاسم نصًا، أو تحمل معرّف مكان، أو تعتمد على الطلب.
// كل خطوة معزولة بـtry/catch — عمود ناقص على قاعدة قديمة مايوقفش الحساب (بيرجع insufficient بدل ما يرمي).
function namesOf(row) {
  const out = { from: String(row.from_place || '').trim(), to: String(row.to_place || '').trim() };
  const byId = (id) => {
    if (!id) return '';
    for (const q of ['SELECT name FROM places WHERE id=? LIMIT 1', 'SELECT name FROM client_places WHERE id=? LIMIT 1']) {
      try { const r = D.db.prepare(q).get(id); if (r && r.name) return String(r.name); } catch (e) { /* جدول/عمود ناقص */ }
    }
    return '';
  };
  if (!out.from && row.from_place_id) out.from = byId(row.from_place_id);
  if (!out.to && row.to_place_id) out.to = byId(row.to_place_id);
  if ((!out.from || !out.to) && row.offer) {
    try {
      const of = D.db.prepare('SELECT from_place,to_place FROM offers WHERE code=?').get(String(row.offer));
      if (of) { if (!out.from) out.from = String(of.from_place || '').trim(); if (!out.to) out.to = String(of.to_place || '').trim(); }
    } catch (e) { /* عمود ناقص */ }
  }
  return out;
}

// ملخص النقلة: بيقرا النقلة ونقاطها من القاعدة
function summary(opCode, thresholdKm) {
  let o = null;
  try { o = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode || '')); } catch (e) { return { planned: null, actual: null, deviation: null, insufficient: 'db: ' + String(e.message) }; }
  if (!o) return { planned: null, actual: null, deviation: null, insufficient: 'no_operation' };
  const nm = namesOf(o);
  const p = plan(placeOf(nm.from), placeOf(nm.to));
  let pts = [];
  try { pts = D.db.prepare('SELECT lat,lng FROM track_points WHERE operation=? ORDER BY ts ASC, id ASC').all(o.code); } catch (e) { pts = []; }
  return {
    planned: p,
    actual: { points: pts.filter(valid).length, km: pts.length ? actualKm(pts) : null },
    deviation: deviation(pts, p.from, p.to, thresholdKm),
    insufficient: p.insufficient || (!pts.length ? 'no_points' : null),
  };
}

module.exports = { km, plan, actualKm, crossTrackKm, deviation, summary, placeOf };
