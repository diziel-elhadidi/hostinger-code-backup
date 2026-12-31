'use strict';
// التتبع المباشر على الخريطة: السائق يفتح رابط خاص برحلته على موبايله ويشارك موقعه، والنظام يعرض الشاحنة على الخريطة.
//   /t/<token>                صفحة السائق (بدون تسجيل دخول، الرابط نفسه هو المفتاح، وصالح لرحلة واحدة فقط)
//   /api/track/<token>        GET بيانات الرحلة للسائق  |  POST نقاط الموقع من موبايل السائق
//   /api/tracking             للموظفين: الرحلات الجارية وآخر موقع لكل شاحنة
//   /api/tracking/<op>        مسار رحلة + رابط السائق   |  POST …/link إنشاء أو تجديد الرابط  |  POST …/stop إيقافه
// الموقع يُستقبل فقط والرحلة جارية. بعد التسليم أو الإلغاء الرابط يقف لوحده.
const crypto = require('node:crypto');
const M = require('./meta'); const D = require('./db'); const K = require('./compute');
let GEO = null; try { GEO = require('./geo-guard'); } catch (e) { GEO = null; }   // let GEO = null; try { GEO = require('./geo-guard'); } catch (e) { GEO = null; }   // حارس المواقع — لو الملف غير موجود يمشي الموقع كما قبل

const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const LIVE_MIN = 5;          // const LIVE_MIN = 5;          // آخر موقع أقدم من ذلك = التتبع متوقف
const MIN_GAP = 8000;        // أقل فاصل بين نقطتين محفوظتين (مللي ثانية)
const MAX_BATCH = 40, MAX_ACC = 3000, PATH_MAX = 400, SEND_EVERY = 20;
// ٢٠٢٦-١٢-٣١ (TRACK-RETENTION-30-NOT-90 · BR-10): مدة الاحتفاظ بقت **إعداد** `track_keep_days` افتراضي **٩٠** يوم.
//   كانت ٣٠ محفورة في الكود (كانت بتمسح نقاط عمرها ٣١ يوم قبل ما BR-10 يسمح).
const KEEP_DAYS_DEFAULT = 90;
function keepDays() {
  try { const v = +((D.getSettings() || {}).track_keep_days); return Number.isFinite(v) && v > 0 ? v : KEEP_DAYS_DEFAULT; } catch (e) { return KEEP_DAYS_DEFAULT; }
}
const KEEP_DAYS = KEEP_DAYS_DEFAULT;   // للتوافق مع أي كود بيقراها
// ٢٠٢٦-١٢-٣١ (قرار main بعد تقدير الحجم): التردد المتكيّف — نقطة كل ٢٠ ثانية **وهي ماشية**، وكل ٥ دقايق **وهي واقفة**.
//   الاتنين إعدادات (`track_interval_moving_s` · `track_interval_idle_s`) مش أرقام محفورة — والافتراضي زي ما محمد وافق.
function intervalSec(moving) {
  const d = moving ? 20 : 300, k = moving ? 'track_interval_moving_s' : 'track_interval_idle_s';
  try { const v = +((D.getSettings() || {})[k]); return Number.isFinite(v) && v > 0 ? v : d; } catch (e) { return d; }
}
const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;

const linkOf = (op) => D.db.prepare('SELECT * FROM track_links WHERE operation=? AND revoked=0 ORDER BY id DESC LIMIT 1').get(op);
const lastPoint = (op) => D.db.prepare('SELECT lat,lng,acc,speed,ts FROM track_points WHERE operation=? ORDER BY ts DESC, id DESC LIMIT 1').get(op);
function live(op, active, route) {
  const pt = lastPoint(op); if (!pt) return null; const age = Math.max(0, Math.round((Date.now() - pt.ts) / 60000));
  if (GEO) {
    const g = GEO.guard([+pt.lat, +pt.lng], route && route.from, route && route.to);
    if (!g.ok) {
      try { console.warn('[geo-guard] live ' + op + ' | ' + g.why + ' | ' + (+pt.lat).toFixed(5) + ',' + (+pt.lng).toFixed(5)); } catch (e) {}
      try { if (typeof D.audit === 'function') D.audit('track_points', op, 'موقع مستبعد', g.why); } catch (e) {}
      return null;
    }
    if (g.corrected) return { lat: g.ll[0], lng: g.ll[1], acc: pt.acc, speed: pt.speed, at: new Date(pt.ts).toISOString(), age_min: age, state: active && age <= LIVE_MIN ? 'live' : 'stale', corrected: true, pos_note: g.why };
    if (g.off_area) return { lat: pt.lat, lng: pt.lng, acc: pt.acc, speed: pt.speed, at: new Date(pt.ts).toISOString(), age_min: age, state: active && age <= LIVE_MIN ? 'live' : 'stale', off_area: true, pos_note: g.why };   // برّه قائمة الدول المسموحة: ملاحظة بس
  }
  return { lat: pt.lat, lng: pt.lng, acc: pt.acc, speed: pt.speed, at: new Date(pt.ts).toISOString(), age_min: age, state: active && age <= LIVE_MIN ? 'live' : 'stale' };
}
function pathOf(op) {
  const rows = D.db.prepare('SELECT lat,lng FROM track_points WHERE operation=? ORDER BY ts, id').all(op); const step = Math.ceil(rows.length / PATH_MAX) || 1;
  return rows.filter((r, i) => i % step === 0 || i === rows.length - 1).map(r => [r.lat, r.lng]);
}
// ---------- CLIENT-TRIP-ODOMETER (منقولة من instinct/client-items-1228-plan5 — نفس الكود بالحرف) ----------
const R_EARTH_KM = 6371.0088;
const rad = (d) => (Number(d) * Math.PI) / 180;
function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(s)));
}
function agreedKmOf(op) {
  try {
    const r = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(op));
    if (r) {
      if (r.distance_km != null && String(r.distance_km).trim() !== '' && Number(r.distance_km) > 0) return Number(r.distance_km);
      const sum = (Number(r.km_loaded) || 0) + (Number(r.km_empty) || 0);
      if (sum > 0) return sum;
      if (r.offer) {
        const o = D.db.prepare('SELECT distance_km FROM offers WHERE code=?').get(String(r.offer));
        if (o && Number(o.distance_km) > 0) return Number(o.distance_km);
      }
    }
  } catch (e) { /* أعمدة ناقصة على قاعدة قديمة — العدّاد يشتغل من غير إجمالي */ }
  return null;
}
function odometerOf(op, totalKm) {
  let rows = [];
  try { rows = D.db.prepare('SELECT lat,lng,ts FROM track_points WHERE operation=? ORDER BY ts, id').all(String(op)); } catch (e) { rows = []; }
  let done = 0;
  for (let i = 1; i < rows.length; i++) done += haversineKm(rows[i - 1], rows[i]);
  const total = totalKm != null && Number(totalKm) > 0 ? Number(totalKm) : agreedKmOf(op);
  const doneR = Math.round(done * 100) / 100;
  const over = total != null ? doneR > total : false;
  return {
    points: rows.length,
    done_km: doneR,
    total_km: total == null ? null : Math.round(total * 100) / 100,
    remaining_km: total == null ? null : Math.round(Math.max(0, total - doneR) * 100) / 100,
    pct: total ? Math.min(100, Math.round((doneR / total) * 100)) : null,
    over,
    over_km: over ? Math.round((doneR - total) * 100) / 100 : 0,
    last_at: rows.length ? new Date(Number(rows[rows.length - 1].ts)).toISOString() : null,
  };
}

function prune() {   // حذف النقاط الأقدم من مدة الاحتفاظ — يرجع عدد الصفوف المحذوفة
  try { const r = D.db.prepare('DELETE FROM track_points WHERE ts<?').run(Date.now() - keepDays() * 86400000); return r.changes || 0; } catch (e) { return 0; }
}
// التقليم مرة واحدة في اليوم (قرار أداء): أول تنفيذ بعد ٥ دقائق من التشغيل وبعدها كل ٢٤ ساعة — لا مع كل رحلة
let pruneTimer = null;
function startPrune() {
  if (pruneTimer) return;
  const run = () => { const t = Date.now(); const n = prune(); if (n) { try { console.log('[prune] track_points deleted=' + n + ' in ' + (Date.now() - t) + 'ms'); } catch (e) {} } };
  const boot = setTimeout(run, 5 * 60000); if (boot.unref) boot.unref();
  pruneTimer = setInterval(run, 86400000); if (pruneTimer.unref) pruneTimer.unref();
}
try { startPrune(); } catch (e) {}

// حفظ نقاط الموقع لرحلة (من رابط السائق أو من تطبيق السائق) بعد تنقيتها. يرجّع عدد النقاط المحفوظة.
function savePoints(op, points) {
  const pts = Array.isArray(points) ? points.slice(-MAX_BATCH) : []; const now = Date.now(); const clean = [];
  for (const x of pts) {
    if (!x || typeof x !== 'object') continue;
    const lat = +x.lat, lng = +x.lng; if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;
    const acc = Number.isFinite(+x.acc) && +x.acc >= 0 ? Math.round(+x.acc) : null; if (acc != null && acc > MAX_ACC) continue;      // قراءة غير دقيقة (برج محمول بعيد)
    let ts = Math.trunc(+x.t); if (!Number.isFinite(ts) || ts > now + 120000 || ts < now - 12 * 3600000) ts = now;                    // ساعة الموبايل غير مضبوطة
    const sp = Number.isFinite(+x.speed) && +x.speed >= 0 && +x.speed < 70 ? Math.round(+x.speed * 3.6) : null;                        // م/ث ← كم/س
    clean.push({ lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, acc, sp, ts });
  }
  clean.sort((a, b2) => a.ts - b2.ts); let saved = 0; const lp = lastPoint(op); let prev = lp ? lp.ts : 0;
  if (!clean.length) return 0;
  const ins = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts) VALUES(?,?,?,?,?,?)');
  D.tx(() => { for (const x of clean) {
    // التردد المتكيّف: واقفة (سرعة صفر أو مش معروفة) ⇒ فاصل الإعداد الواقف (٣٠٠ ث) · ماشية ⇒ فاصل الإعداد المتحرك (٢٠ ث).
    const gap = Math.max(MIN_GAP, (Number(x.sp) > 0 ? intervalSec(true) : intervalSec(false)) * 1000);
    if (x.ts - prev < gap) continue;
    ins.run(op, x.lat, x.lng, x.acc, x.sp, x.ts); prev = x.ts; saved++;
  } });   // دفعة واحدة في معاملة: تتحفظ كلها أو ما تتحفظش
  return saved;
}

// ---------- حد أقصى للطلبات (لكل رابط ولكل عنوان) ----------
const hits = new Map();
function tooMany(key, max) { const now = Date.now(); let r = hits.get(key); if (!r || now - r.t > 60000) { r = { n: 0, t: now }; hits.set(key, r); } r.n++; if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 60000) hits.delete(k); return r.n > max; }

// ---------- صفحة السائق (بدون تسجيل دخول) ----------
async function publicRoute({ req, res, p, method, send, readBody, ip }) {
  if (p[0] !== 'track') return false;
  const gone = () => (send(res, 404, { error: 'رابط التتبع غير صالح أو تم إيقافه. اطلب رابط جديد من الشركة.' }), true);
  if (tooMany('ip|' + ip, 600)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
  if (!p[1] || p[2] || !TOKEN_RE.test(p[1])) return gone();
  const L = D.db.prepare('SELECT * FROM track_links WHERE token=?').get(p[1]); if (!L || L.revoked) return gone();
  if (tooMany('tok|' + L.id, 40)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
  const c = K.computeAll(); const o = c.maps.ops.get(L.operation); if (!o) return gone();
  const active = ACTIVE.includes(o.status) && (!o.approval || o.approval === 'معتمد');
  if (method === 'GET') {
    // TRACK-PUBLIC-LINK-DECISION (قرار محمد 285597417: «يفضل» — اللينك العام بيفضل من غير دخول):
    // نفس قايمة الحقول المحظورة على النقلة والخط الزمني بتتطبق هنا: مفيش سعر عربية/مورد،
    // ولا تأمين، ولا تليفون سواق، ولا هامش، ولا عمولة. واللوحة مستخبية لحد «تم الاتفاق».
    const _agreedPub = (() => {
      try { const f = o.offer ? c.maps.off.get(String(o.offer)) : null; return String((f && f.status) || '') === 'تم الاتفاق'; } catch (e) { return false; }
    })();
    const _pubTrip = { track_no: require('./pubtrack').ensureTrackNo(o.code) || '', code: o.code, from_place: o.from_place || '', to_place: o.to_place || '',
      driver_name: (c.maps.drv.get(o.driver) || {}).display_handle || String(o.driver_name || '').trim().split(/\s+/).filter(Boolean).map((w) => w[0] + '.').join(' ') };   // اسم السواق مقنّع
    if (_agreedPub) _pubTrip.plate = o.plate || '';
    return send(res, 200, { company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', active, ended: !active, every: SEND_EVERY, trip: _pubTrip }), true;
  }
  if (method === 'POST') {
    if (!active) return send(res, 200, { ok: true, ended: true, saved: 0 }), true;
    const b = await readBody(req, 20000); const saved = savePoints(o.code, b.points);
    if (saved) D.db.prepare('UPDATE track_links SET first_at=COALESCE(first_at,?), last_at=? WHERE id=?').run(D.now(), D.now(), L.id);
    return send(res, 200, { ok: true, saved, every: SEND_EVERY }), true;
  }
  return gone();
}

// ---------- للموظفين ----------
function summary(o, c, u) {
  const seePhone = u.role === 'admin';   // الرقم الحقيقي للإدارة فقط (بند كود السائق)
  const d = c.maps.drv.get(o.driver); const active = ACTIVE.includes(o.status); const L = linkOf(o.code);
  // بند ٢٤٥: شاشة التتبع للموظف كانت بتعرض آخر موقع والسرعة بس. بنحسب وقت الوصول المتوقع من آخر نقطة
  // لموقع الوصول (متوسط ٥٠ كم/س زي رابط العميل بالحرف)، والميعاد من delivery_date (آخر لحظة في اليوم).
  const _dest = (() => { const n = String(o.to_place || '').trim(); if (!n) return null;
    try { const r = D.db.prepare('SELECT lat,lng FROM places WHERE name=? LIMIT 1').get(n); return r && isFinite(Number(r.lat)) && isFinite(Number(r.lng)) ? { lat: Number(r.lat), lng: Number(r.lng) } : null; } catch (e) { return null; } })();
  const _lp = lastPoint(o.code);
  const _km = (_lp && _dest && isFinite(Number(_lp.lat)) && isFinite(Number(_lp.lng)))
    ? (() => { const R = 6371, r = (x) => x * Math.PI / 180, dLat = r(_dest.lat - Number(_lp.lat)), dLng = r(_dest.lng - Number(_lp.lng));
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(r(Number(_lp.lat))) * Math.cos(r(_dest.lat)) * Math.sin(dLng / 2) ** 2;
      return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10; })() : null;
  const _etaMin = _km != null ? Math.max(1, Math.round((_km / 50) * 60)) : null;
  const _etaAt = _etaMin != null ? new Date(Date.now() + _etaMin * 60000).toISOString() : null;
  const _dueAt = o.delivery_date ? (() => { const t = Date.parse(String(o.delivery_date).slice(0, 10) + 'T23:59:00'); return isFinite(t) ? new Date(t).toISOString() : null; })() : null;
  return { code: o.code, remaining_km: _km, eta_minutes: _etaMin, eta_at: _etaAt, due_at: _dueAt, client_name: o.client_name || '', from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate || '', truck: o.truck, driver_name: (d && d.display_handle) || o.driver_name || '', driver_code: (d && d.driver_code) || o.driver || '', driver_phone: seePhone && d ? (d.phone || '') : '',
    status: o.status, active, has_link: !!L, has_app: !!D.db.prepare("SELECT 1 FROM users WHERE role='driver' AND party=? AND active=1").get(o.driver || ''), started: !!(L && L.first_at), live: live(o.code, active) };
}
async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'tracking') return false; const SC = require('./scope');
  const def = M.entities.operations; if (!def.read.includes(u.role)) throw forbid(); const canManage = (def.editDefault || def.update).includes(u.role);
  const c = K.computeAll();
  if (method === 'GET' && !p[1]) {
    const rows = c.R.operations.filter(o => ACTIVE.includes(o.status) && (!o.approval || o.approval === 'معتمد') && SC.see('operations', o, u, c)).map(o => summary(o, c, u));
    const rank = (r) => r.live ? (r.live.state === 'live' ? 0 : 1) : 2; rows.sort((a, b2) => rank(a) - rank(b2) || a.code.localeCompare(b2.code));
    return send(res, 200, { trips: rows, can_manage: canManage, live_min: LIVE_MIN }), true;
  }
  const o = c.maps.ops.get(p[1]); if (!o || !SC.see('operations', o, u, c)) throw nf('العملية غير موجودة');
  if (method === 'GET' && !p[2]) {
    const L = linkOf(o.code);
    return send(res, 200, Object.assign(summary(o, c, u), { path: pathOf(o.code), can_manage: canManage, link: canManage && L ? { token: L.token, created_at: L.created_at, created_by: L.created_by, first_at: L.first_at, last_at: L.last_at } : null })), true;
  }
  if (method === 'POST' && p[2] === 'link') {
    if (!canManage) throw forbid('إنشاء رابط التتبع لموظفي التشغيل والإدارة'); if (!ACTIVE.includes(o.status)) throw bad('التتبع للرحلات الجارية فقط'); if (o.approval && o.approval !== 'معتمد') throw bad('العملية لا تزال في انتظار موافقة الإدارة');
    const b = await readBody(req); let L = linkOf(o.code);
    if (!L || b.renew) {
      D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run(o.code);
      const token = crypto.randomBytes(24).toString('base64url');
      D.db.prepare('INSERT INTO track_links(token,operation,created_at,created_by) VALUES(?,?,?,?)').run(token, o.code, D.now(), u.username);
      D.audit(u.username, b.renew ? 'track_link_renew' : 'track_link_create', 'operations', o.code); L = linkOf(o.code);
    }
    return send(res, 200, { token: L.token }), true;
  }
  if (method === 'POST' && p[2] === 'stop') {
    if (!canManage) throw forbid(); D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run(o.code); D.audit(u.username, 'track_link_stop', 'operations', o.code);
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}
function ensureWatch(opCode, byUser = 'system') {   // function ensureWatch(opCode, byUser = 'system') {   // 2026-12-08: توكن مشاركة للقراءة فقط (يُقفل لما تنتهي الشحنة)
  const L = ensureLink(opCode, byUser);
  if (!L) return null;
  if (L.wtoken) return L;
  const wt = crypto.randomBytes(24).toString('base64url');
  D.db.prepare('UPDATE track_links SET wtoken=? WHERE id=?').run(wt, L.id);
  return linkOf(opCode);
}
const watchOf = (wt) => D.db.prepare('SELECT * FROM track_links WHERE wtoken=?').get(String(wt || ''));

function ensureLink(opCode, byUser = 'system') {
  let L = linkOf(opCode);
  if (!L) {
    const token = crypto.randomBytes(24).toString('base64url');
    D.db.prepare('INSERT INTO track_links(token,operation,created_at,created_by) VALUES(?,?,?,?)').run(token, opCode, D.now(), byUser);
    D.audit(byUser, 'track_link_create', 'operations', opCode);
    L = linkOf(opCode);
  }
  return L;
}
module.exports = { keepDays, intervalSec, KEEP_DAYS_DEFAULT, route, publicRoute, live, pathOf, savePoints, odometerOf, agreedKmOf, tooMany, ensureLink, ensureWatch, watchOf, linkOf, ACTIVE, LIVE_MIN, SEND_EVERY, TOKEN_RE };
