'use strict';
// pubtrack.js — التتبع العام بكود/لينك من غير تسجيل دخول (طلب محمد 2026-12-18).
// الأمان: توكن عشوائي طويل في اللينك (مش الكود المتسلسل) + حد ٣٠ طلب/دقيقة لكل IP + noindex.
// الرد محدود: كود النقلة · الحالة · المرحلة · آخر موقع · المسافة المتبقية · الوصول المتوقع.
// **مفيش أي حقل مالي أو شخصي** — لا سعر ولا عميل ولا سواق ولا مستندات.
const D = require('./db');
const TR = require('./track');
const crypto = require('crypto');
const K = require('./compute');

const PER_MIN = 30;
const money = new Set(['price', 'client_price', 'supplier_price', 'total', 'amount', 'cost', 'margin', 'paid', 'due', 'vat', 'invoice']);
const STAGE = { 'جاري التنفيذ': 'بدأت الرحلة', 'تم التحميل': 'اتحمّلت الشحنة', 'في الطريق': 'في الطريق', 'تم التسليم': 'اتسلّمت', 'مقفلة مالياً': 'خلصت', 'ملغاة': 'اتلغت' };
const hav = (a, b, c, d) => { const R = 6371, t = (x) => x * Math.PI / 180; const dLat = t(c - a), dLng = t(d - b); const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dLng / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10; };

function destOf(o) {
  const name = String(o.to_place || '').trim(); if (!name) return null;
  for (const q of ['SELECT lat,lng FROM places WHERE name=? LIMIT 1', 'SELECT lat,lng FROM client_places WHERE name=? LIMIT 1']) {
    try { const r = D.db.prepare(q).get(name); if (r && isFinite(Number(r.lat)) && isFinite(Number(r.lng))) return { lat: Number(r.lat), lng: Number(r.lng) }; } catch (e) { if (!/no such table/i.test(String(e.message))) throw e; }
  }
  return null;
}

// رقم تتبع مستقل للشحنة: DZ + ١٠ حروف/أرقام عشوائية — مش متسلسل، ومش كود النقلة الداخلي.
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
try { const cols = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name)); if (!cols.has('track_no')) D.db.exec('ALTER TABLE operations ADD COLUMN track_no TEXT'); } catch (e) { if (!/duplicate column/i.test(String(e.message))) throw e; }
try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_ops_track_no ON operations(track_no) WHERE track_no IS NOT NULL'); } catch (e) { if (!/already exists/i.test(String(e.message))) throw e; }
const newTrackNo = () => 'DZ' + Array.from(crypto.randomBytes(10)).map((b) => ALPHA[b % ALPHA.length]).join('');
function _opTrackRow(code) {
  // 2026-12-22: الرقم بيتخزن على العرض لو موجود، وإلا على النقلة نفسها — قبل كده UPDATE على صفر صفوف
  // كان بيرجّع رقم مش متخزن أصلًا: الرقم بيتغير كل نداء واللينك اللي بيتبعت للعميل بيرد ٤٠٤.
  // UJ-TRACK-PUB: فلتر is_test العام بيشيل النقلة التجريبية من القراءة، والقرار (١٨ ديسمبر)
  // إن النقلات التجريبية بتتتبع عادي — فالسؤال هنا بيتشغّل بـwithTest عشان الصف يبان.
  const q = () => D.db.prepare('SELECT o.code, o.track_no AS op_track, f.track_no AS offer_track FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(String(code));
  try { return (typeof D.withTest === 'function') ? D.withTest(q) : q(); } catch (e) { return null; }
}
// UJ-TRACK-PUB (٢٨ ديسمبر): الرقم اللي بيتسلّم للعميل لازم يكون هو اللي اللينك العام بيقبله.
// قبل كده ensureTrackNo كان بيرجّع offers.track_no المقروء (YYMM-0001) على إنه رقم التتبع العام،
// والـAPI بيرفضه بالـregex (DZ + ١٠) ⇒ العميل بيدخل رقمه فياخد ٤٠٤.
// القاعدة دلوقتي: الرقم العام هو الـDZ بس، وبيتخزن على النقلة (operations.track_no) — ورقم
// العرض المقروء ما بيتكتبش عليه ومحدش بياخده كلينك عام.
const isPublicNo = (no) => /^DZ[A-Z0-9]{10}$/.test(String(no || '').trim().toUpperCase());
function ensureTrackNo(opCode) {
  const code = String(opCode || ''); if (!code) return null;
  const row = _opTrackRow(code);
  if (row) {
    if (isPublicNo(row.op_track)) return String(row.op_track).trim().toUpperCase();
    if (isPublicNo(row.offer_track)) return String(row.offer_track).trim().toUpperCase();
  }
  for (let i = 0; i < 8; i++) {
    const no = newTrackNo();
    let ch = 0;
    // لو العرض عنده رقم مقروء، الرقم العام بيتكتب على النقلة؛ ولو مفيش أي رقم، بيتكتب على العرض
    const onOp = !!(row && row.offer_track);
    try {
      ch = onOp
        ? Number(D.db.prepare('UPDATE operations SET track_no=? WHERE code=?').run(no, code).changes) || 0
        : Number(D.db.prepare('UPDATE offers SET track_no=? WHERE code=(SELECT offer FROM operations WHERE code=?)').run(no, code).changes) || 0;
    } catch (e) { if (/UNIQUE/i.test(String(e.message))) continue; ch = 0; }
    if (!ch) {
      try { ch = Number(D.db.prepare('UPDATE operations SET track_no=? WHERE code=?').run(no, code).changes) || 0; }
      catch (e) { if (/UNIQUE/i.test(String(e.message))) continue; ch = 0; }
    }
    if (ch) return no;
  }
  return null;
}
// TRACK-LINK-NO-REVOKE (٢٨ ديسمبر): رقم التتبع العام كان مش قابل للإلغاء — «إيقاف» بيكدب واللينك بيفضل شغال.
//   الإلغاء بيتسجل على الرقم نفسه، وbyTrackNo بيرجّع null بعده (يعني الـAPI بيرد ٤٠٤ «رابط متوقف»).
function ensureRevocations() { try { D.db.exec('CREATE TABLE IF NOT EXISTS track_revocations(track_no TEXT PRIMARY KEY, at TEXT, by TEXT)'); } catch (e) { } }
function isRevoked(no) {
  ensureRevocations();
  const t = String(no || '').trim().toUpperCase(); if (!t) return false;
  try { return !!D.db.prepare('SELECT 1 FROM track_revocations WHERE track_no=?').get(t); } catch (e) { return false; }
}
function revoke(no, by) {
  ensureRevocations();
  const t = String(no || '').trim().toUpperCase();
  if (!/^DZ[A-Z0-9]{10}$/.test(t)) return { ok: false, error: 'رقم تتبع غير صالح' };
  try { D.db.prepare('INSERT INTO track_revocations(track_no,at,by) VALUES(?,?,?) ON CONFLICT(track_no) DO NOTHING').run(t, D.now(), String(by || 'system')); }
  catch (e) { return { ok: false, error: e.message }; }
  try { D.audit(by || 'system', 'track_revoke', 'operations', t); } catch (e) { }
  return { ok: true, track_no: t };
}
// رقم التتبع العام لنقلة — الرقم اللي بيتعرض للعميل هو نفسه اللي اللينك بيفتحه
function trackNoOf(code) {
  const no = ensureTrackNo(code);
  return no || '';
}
function byTrackNo(no) {
  const t = String(no || '').trim().toUpperCase();
  if (!/^DZ[A-Z0-9]{10}$/.test(t)) return null;
  if (isRevoked(t)) return null;   // TRACK-LINK-NO-REVOKE: رقم ملغي = ٤٠٤
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  // UJ-TRACK-PUB: نفس السبب — التتبع العام بيشوف النقلة التجريبية كمان (مفيش فلوس في الرد).
  const q = () => D.db.prepare('SELECT o.*, f.status AS offer_status FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE UPPER(f.track_no)=? OR UPPER(o.track_no)=?').get(t, t) || null;
  try { return (typeof D.withTest === 'function') ? D.withTest(q) : q(); } catch (e) { return { err: String(e.message) }; }
}

function payload(token) {
  const o0 = byTrackNo(token);
  if (!o0) return null;
  const o = o0;   // 2026-12-18: من صف النقلة مباشرة — computeAll بيرمي على نقلات ناقصة البيانات، والتتبع مالوش لازمة بيه
  // 2026-12-18 (موافقة محمد): النقلات التجريبية (is_test) بتتتبع عادي — العلامة بتشيلها من التقارير والحسابات، مش من التتبع
  const pt = (() => { try { return D.db.prepare('SELECT lat,lng,ts FROM track_points WHERE operation=? ORDER BY ts DESC, id DESC LIMIT 1').get(o.code); } catch (e) { return { track_no: null, err: String(e.message) }; } })();
  const last = pt && isFinite(Number(pt.lat)) && isFinite(Number(pt.lng)) ? { lat: Number(pt.lat), lng: Number(pt.lng), at: new Date(Number(pt.ts)).toISOString(), minutes_ago: Math.max(0, Math.round((Date.now() - Number(pt.ts)) / 60000)) } : null;
  const dest = destOf(o);
  const remaining_km = last && dest ? hav(last.lat, last.lng, dest.lat, dest.lng) : null;
  const eta_minutes = remaining_km != null ? Math.max(1, Math.round((remaining_km / 50) * 60)) : null;   // ٥٠ كم/س متوسط تشغيلي
  const out = {
    track_no: String(token || '').trim().toUpperCase(),
    code: o.code,
    status: o.status || '',
    stage: STAGE[String(o.status || '')] || '',
    from_place: o.from_place || '',
    to_place: o.to_place || '',
    last_position: last,
    remaining_km,
    eta_minutes,
    eta_at: eta_minutes != null ? new Date(Date.now() + eta_minutes * 60000).toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  // UI-187 (قرار محمد ٢٥ ديسمبر): الصفحة كانت بتعرض «مراحل الرحلة» فاضية والخريطة بتقول «الموقع متاح من رابط التتبع»
  //   رغم إن الرد فيه last_position وeta_at. بقى الرد فيه stages وlive وpath بنفس شكل ما الصفحة بتقرا.
  const SEQ = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
  const curIdx = SEQ.indexOf(String(o.status || ''));
  out.stages = SEQ.map((st, i) => ({ key: st, label: STAGE[st] || st, done: curIdx >= 0 && i <= curIdx, current: i === curIdx }));
  out.live = last ? { lat: last.lat, lng: last.lng, at: last.at, minutes_ago: last.minutes_ago, state: 'live' } : null;
  // UI-189: كارت السائق — اسم أول فقط + لوحة العربية، بدون رقم تليفون (بيانات شخصية ما تطلعش برقم تتبع)
  // RADAR-PLATE-HIDDEN-UNTIL-AGREED (قرار محمد ٢٨٢٠١٦٣٤١ — عبر main ٢٨ ديسمبر): لوحة العربية ما تطلعش
  //   في رد التتبع العام قبل «تم الاتفاق». قبل كده كانت بتطلع مع أول نقطة موقع مهما كانت حالة العرض.
  const AGREED_STATES = ['تم الاتفاق', 'مقفول', 'مقفلة مالياً', 'تم التسليم'];
  const agreed = AGREED_STATES.includes(String(o.offer_status || ''));
  try {
    const drv = o.driver ? D.db.prepare('SELECT name FROM drivers WHERE code=?').get(o.driver) : null;
    const first = drv && drv.name ? String(drv.name).trim().split(/\s+/)[0] : '';
    out.driver = first ? (agreed ? { name: first, truck_plate: o.truck ? String(o.truck) : null } : { name: first }) : null;
  } catch (e) { out.driver = null; }
  try {
    out.path = D.db.prepare('SELECT lat,lng,ts FROM track_points WHERE operation=? AND lat IS NOT NULL AND lng IS NOT NULL ORDER BY ts ASC, id ASC LIMIT 300').all(o.code)
      .map((r) => ({ lat: Number(r.lat), lng: Number(r.lng), at: new Date(Number(r.ts)).toISOString() }));
  } catch (e) { out.path = []; }
  // CANCELLED-TRIP-NOT-FILTERED (قرار محمد ٣١ ديسمبر — عبر main): النقلة الملغاة ما تبقاش «صفحة مش موجودة» (٤٠٤)
  //   ولا تتعرض كأنها في الطريق. بتتعرض بحالة «ملغاة» واضحة بسبب مقروء، ومن غير أي بيانات حساسة.
  //   عشان كده: بنشيل الوصول المتوقع والمسافة والموقع ولوحة/اسم السواق، وبنعلّم cancelled على الرد.
  const CANCEL_STATES = ['ملغاة', 'ملغي', 'مرفوضة من المورد'];
  if (CANCEL_STATES.includes(String(o.status || '').trim())) {
    out.cancelled = true;
    out.cancelled_message = 'النقلة اتلغت — مش هتتحرك ومفيش تسليم متوقع. لو محتاج تفاصيل، تواصل مع ديزل.';
    out.stage = 'اتلغت';
    out.stages = SEQ.map((st) => ({ key: st, label: STAGE[st] || st, done: false, current: false }));
    out.live = null; out.path = []; out.last_position = null;
    out.remaining_km = null; out.eta_minutes = null; out.eta_at = null; out.driver = null;
  }
  for (const k of Object.keys(out)) if (money.has(k)) delete out[k];
  return out;
}

async function apiRoute({ req, res, p, method, send, ip }) {
  if (p[0] !== 'public' || p[1] !== 'track') return false;
  if (method !== 'GET') { send(res, 405, { error: 'طريقة غير مدعومة' }); return true; }
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (TR.tooMany('pubtrack|' + String(ip || '-'), PER_MIN)) { send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }); return true; }
  const d = payload(p[2]);
  if (!d) { send(res, 404, { error: 'رابط التتبع غير صالح أو متوقف' }); return true; }
  send(res, 200, d); return true;
}

function page(token) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>تتبع الشحنة · ديزل</title>
<style>body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;background:#f6f8f7;margin:0;padding:18px;color:#111}
.card{background:#fff;border-radius:14px;padding:16px;max-width:520px;margin:0 auto;box-shadow:0 2px 10px rgba(0,0,0,.06)}
h1{font-size:18px;margin:0 0 4px;color:#0b3d2e}.muted{color:#667;font-size:13px}
.row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eef2f0;font-size:14px}
.row b{color:#0b3d2e}.err{color:#b00020}
.cancel{background:#fdecec;border:1px solid #f3c2c2;color:#8a1020;border-radius:10px;padding:12px;font-size:15px;font-weight:700;margin-bottom:10px}</style></head><body>
<div class="card"><h1>تتبع الشحنة</h1><div class="muted">ديزل — نقل بري</div>
<div id="c" class="muted" style="margin-top:12px">بيتم التحميل…</div></div>
<script>
fetch('/api/public/track/' + encodeURIComponent(${JSON.stringify(token)}), { headers: { 'Accept': 'application/json' } })
 .then(r => r.json()).then(d => {
   const c = document.getElementById('c');
   if (!d || d.error) { c.className = 'err'; c.textContent = (d && d.error) || 'رابط غير صالح'; return; }
   if (d.cancelled) {
     c.className = '';
     const crow = [['كود النقلة', d.code], ['الحالة', 'ملغاة'], ['من', d.from_place], ['إلى', d.to_place]];
     c.innerHTML = '<div class="cancel">✕ ' + (d.cancelled_message || 'النقلة اتلغت') + '</div>'
       + crow.map(([k, v]) => '<div class="row"><span>' + k + '</span><b>' + (v || '—') + '</b></div>').join('');
     return;
   }
   const rows = [['كود النقلة', d.code], ['الحالة', d.status], ['المرحلة', d.stage], ['من', d.from_place], ['إلى', d.to_place],
     ['المسافة المتبقية', d.remaining_km == null ? '—' : d.remaining_km + ' كم'],
     ['الوصول المتوقع', d.eta_at ? new Date(d.eta_at).toLocaleString('ar-EG') : '—'],
     ['آخر تحديث للموقع', d.last_position ? d.last_position.minutes_ago + ' دقيقة' : 'لسه ما وصلش']];
   c.className = '';
   c.innerHTML = rows.map(([k, v]) => '<div class="row"><span>' + k + '</span><b>' + (v || '—') + '</b></div>').join('');
 }).catch(() => { const c = document.getElementById('c'); c.className = 'err'; c.textContent = 'تعذّر التحميل، جرّب تاني'; });
</script></body></html>`;
}

async function pageRoute({ req, res, p, method, ip }) {
  if (p[0] !== 't' || !p[1] || p[2] || method !== 'GET') return false;
  if (TR.tooMany('pubtrackp|' + String(ip || '-'), PER_MIN)) { res.writeHead(429, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }); res.end('<h1>محاولات كثيرة</h1>'); return true; }
  const d = payload(p[1]);
  res.writeHead(d ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  res.end(d ? page(p[1]) : '<h1>رابط غير صالح</h1>');
  return true;
}

module.exports = { apiRoute, pageRoute, payload, page, ensureTrackNo, byTrackNo, newTrackNo, PER_MIN, STAGE, revoke, isRevoked, trackNoOf, isPublicNo };
