'use strict';
// التتبع المباشر على الخريطة: السائق يفتح رابط خاص برحلته على موبايله ويشارك موقعه، والنظام يعرض الشاحنة على الخريطة.
//   /t/<token>                صفحة السائق (بدون تسجيل دخول، الرابط نفسه هو المفتاح، وصالح لرحلة واحدة فقط)
//   /api/track/<token>        GET بيانات الرحلة للسائق  |  POST نقاط الموقع من موبايل السائق
//   /api/tracking             للموظفين: الرحلات الجارية وآخر موقع لكل شاحنة
//   /api/tracking/<op>        مسار رحلة + رابط السائق   |  POST …/link إنشاء أو تجديد الرابط  |  POST …/stop إيقافه
// الموقع يُستقبل فقط والرحلة جارية. بعد التسليم أو الإلغاء الرابط يقف لوحده.
const crypto = require('node:crypto');
const M = require('./meta'); const D = require('./db'); const K = require('./compute');
let GEO = null; try { GEO = require('./geo-guard'); } catch (e) { GEO = null; }   // حارس المواقع: لو الملف مش موجود الموقع بيمشي زي الأول

const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const LIVE_MIN = 5;          // آخر موقع أقدم من كده = التتبع متوقف
const MIN_GAP = 8000;        // أقل فاصل بين نقطتين محفوظتين (مللي ثانية)
const MAX_BATCH = 40, MAX_ACC = 3000, KEEP_DAYS = 30, PATH_MAX = 400, SEND_EVERY = 20;
const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;
try { D.db.exec('ALTER TABLE track_links ADD COLUMN wtoken TEXT'); } catch {}
try { D.db.exec('ALTER TABLE track_points ADD COLUMN unverified INTEGER DEFAULT 0'); } catch {}

const linkOf = (op) => D.db.prepare('SELECT * FROM track_links WHERE operation=? AND revoked=0 ORDER BY id DESC LIMIT 1').get(op);
const lastPoint = (op) => D.db.prepare('SELECT lat,lng,acc,speed,ts,unverified FROM track_points WHERE operation=? ORDER BY ts DESC, id DESC LIMIT 1').get(op);
function live(op, active) {
  const pt = lastPoint(op); if (!pt) return null; const age = Math.max(0, Math.round((Date.now() - pt.ts) / 60000));
  if (GEO) {   // نقطة في البحر أو بره مصر ما تتعرضش
    const g = GEO.guard([+pt.lat, +pt.lng]);
    if (!g.ok) { try { D.audit('track_points', op, 'موقع مستبعد', g.why); } catch (e) {} return null; }
    if (g.corrected) return { lat: g.ll[0], lng: g.ll[1], acc: pt.acc, speed: pt.speed, at: new Date(pt.ts).toISOString(), age_min: age, unverified: !!pt.unverified, state: active && age <= LIVE_MIN ? 'live' : 'stale', corrected: true, pos_note: g.why };
    if (g.off_area) return { lat: pt.lat, lng: pt.lng, acc: pt.acc, speed: pt.speed, at: new Date(pt.ts).toISOString(), age_min: age, unverified: !!pt.unverified, state: active && age <= LIVE_MIN ? 'live' : 'stale', off_area: true, pos_note: g.why };
  }
  return { lat: pt.lat, lng: pt.lng, acc: pt.acc, speed: pt.speed, at: new Date(pt.ts).toISOString(), age_min: age, unverified: !!pt.unverified, state: active && age <= LIVE_MIN ? 'live' : 'stale' };
}
function pathOf(op) {
  const rows = D.db.prepare('SELECT lat,lng FROM track_points WHERE operation=? ORDER BY ts, id').all(op); const step = Math.ceil(rows.length / PATH_MAX) || 1;
  return rows.filter((r, i) => i % step === 0 || i === rows.length - 1).map(r => [r.lat, r.lng]);
}
function prune() {   // حذف النقاط الأقدم من مدة الاحتفاظ — بترجّع عدد الصفوف اللي اتحذفت
  try { const r = D.db.prepare('DELETE FROM track_points WHERE ts<?').run(Date.now() - KEEP_DAYS * 86400000); return r.changes || 0; } catch (e) { return 0; }
}
// التقليم مرة واحدة في اليوم: أول تنفيذ بعد ٥ دقايق من التشغيل وبعدها كل ٢٤ ساعة — مش مع كل رحلة
let pruneTimer = null;
function startPrune() {
  if (pruneTimer) return;
  const run = () => { const t = Date.now(); const n = prune(); if (n) { try { console.log('[prune] track_points deleted=' + n + ' in ' + (Date.now() - t) + 'ms'); } catch (e) {} } };
  const boot = setTimeout(run, 5 * 60000); if (boot.unref) boot.unref();
  pruneTimer = setInterval(run, 86400000); if (pruneTimer.unref) pruneTimer.unref();
}
try { startPrune(); } catch (e) {}

// حفظ نقاط الموقع لرحلة (من رابط السائق أو من تطبيق السائق) بعد تنقيتها. يرجّع عدد النقاط المحفوظة.
const R = 6371000, toRad = (d) => d * Math.PI / 180;
function meters(a, b) {
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function savePoints(op, points, unverified = 0) {
  const pts = Array.isArray(points) ? points.slice(-MAX_BATCH) : []; const now = Date.now(); const clean = [];
  for (const x of pts) {
    if (!x || typeof x !== 'object') continue;
    const lat = +x.lat, lng = +x.lng; if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;
    const acc = Number.isFinite(+x.acc) && +x.acc >= 0 ? Math.round(+x.acc) : null; if (acc != null && acc > MAX_ACC) continue;
    let ts = Math.trunc(+x.t); if (!Number.isFinite(ts) || ts > now + 120000 || ts < now - 12 * 3600000) ts = now;
    const sp = Number.isFinite(+x.speed) && +x.speed >= 0 && +x.speed < 70 ? Math.round(+x.speed * 3.6) : null;
    clean.push({ lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, acc, sp, ts });
  }
  clean.sort((a, b2) => a.ts - b2.ts);
  let saved = 0, rejected = 0; const lp = lastPoint(op); let prev = lp ? lp.ts : 0;
  let last = lp ? { lat: lp.lat, lng: lp.lng, ts: lp.ts } : null;
  const ins = D.db.prepare('INSERT INTO track_points(operation,lat,lng,acc,speed,ts,unverified) VALUES(?,?,?,?,?,?,?)');
  D.tx(() => { for (const x of clean) {
    if (x.ts - prev < MIN_GAP) continue;
    if (last) {
      const dist = meters(last, x);
      const dtH = Math.max((x.ts - last.ts) / 3600000, 1 / 3600);
      const kmh = (dist / 1000) / dtH;
      if (dist > 200000 || kmh > 140) { rejected++; continue; }
    }
    ins.run(op, x.lat, x.lng, x.acc, x.sp, x.ts, unverified ? 1 : 0);
    prev = x.ts; saved++; last = { lat: x.lat, lng: x.lng, ts: x.ts };
  } });   // الدفعة كلها في معاملة واحدة
  return saved;
}

// ---------- حد أقصى للطلبات (لكل رابط ولكل عنوان) ----------
const hits = new Map();
function tooMany(key, max) { return require('./rate').hit('tr|' + key, 60000) > max; }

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
    return send(res, 200, { company: c.S.company_name, whatsapp: c.S.emergency_whatsapp || '', active, ended: !active, every: SEND_EVERY,
      trip: { code: o.code, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate || '', driver_name: (c.maps.drv.get(o.driver) || {}).display_handle || String(o.driver_name || '').trim().split(/\s+/).filter(Boolean).map(w => w[0] + '.').join(' ') } }), true;   // اسم السواق مقنّع في الصفحة العامة
  }
  if (method === 'POST') {
    if (!active) return send(res, 200, { ok: true, ended: true, saved: 0 }), true;
    let given = String(req.headers['x-track-key'] || '');
    if (!given) { try { given = new URL(String(req.url || ''), 'https://x').searchParams.get('w') || ''; } catch (e) { given = ''; } }
    const legacy = !L.wtoken;
    if (!legacy) { const a1 = Buffer.from(given), b1 = Buffer.from(String(L.wtoken)); if (a1.length !== b1.length || !crypto.timingSafeEqual(a1, b1)) return send(res, 403, { error: 'مفتاح التتبع غير صحيح' }), true; }
    const b = await readBody(req, 20000); const saved = savePoints(o.code, b.points, legacy ? 1 : 0);
    if (saved) D.db.prepare('UPDATE track_links SET first_at=COALESCE(first_at,?), last_at=? WHERE id=?').run(D.now(), D.now(), L.id);
    return send(res, 200, { ok: true, saved, every: SEND_EVERY }), true;
  }
  return gone();
}

// ---------- للموظفين ----------
function summary(o, c, u) {
  const seePhone = u.role === 'admin';   // الرقم الحقيقي للإدارة فقط
  const d = c.maps.drv.get(o.driver); const active = ACTIVE.includes(o.status); const L = linkOf(o.code);
  return { code: o.code, client_name: o.client_name || '', from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate || '', truck: o.truck, driver_name: o.driver_name || '', driver_phone: seePhone && d ? (d.phone || '') : '',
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
    return send(res, 200, Object.assign(summary(o, c, u), { path: pathOf(o.code), can_manage: canManage, link: canManage && L ? { token: L.token, w: L.wtoken || null, created_at: L.created_at, created_by: L.created_by, first_at: L.first_at, last_at: L.last_at } : null })), true;
  }
  if (method === 'POST' && p[2] === 'link') {
    if (!canManage) throw forbid('إنشاء رابط التتبع لموظفي التشغيل والإدارة'); if (!ACTIVE.includes(o.status)) throw bad('التتبع للرحلات الجارية فقط'); if (o.approval && o.approval !== 'معتمد') throw bad('العملية لسه مستنية موافقة الإدارة');
    const b = await readBody(req); let L = linkOf(o.code);
    if (!L || b.renew) {
      D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run(o.code);
      const token = crypto.randomBytes(24).toString('base64url');
      const wtoken = crypto.randomBytes(32).toString('base64url');
      D.db.prepare('INSERT INTO track_links(token,operation,created_at,created_by,wtoken) VALUES(?,?,?,?,?)').run(token, o.code, D.now(), u.username, wtoken);
      D.audit(u.username, b.renew ? 'track_link_renew' : 'track_link_create', 'operations', o.code); L = linkOf(o.code);
    }
    return send(res, 200, { token: L.token, w: L.wtoken || null }), true;
  }
  if (method === 'POST' && p[2] === 'stop') {
    if (!canManage) throw forbid(); D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run(o.code); D.audit(u.username, 'track_link_stop', 'operations', o.code);
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}
function ensureLink(opCode, byUser = 'system') {
  let L = linkOf(opCode);
  if (!L) {
    const token = crypto.randomBytes(24).toString('base64url');
    const wtoken = crypto.randomBytes(32).toString('base64url');
    D.db.prepare('INSERT INTO track_links(token,operation,created_at,created_by,wtoken) VALUES(?,?,?,?,?)').run(token, opCode, D.now(), byUser, wtoken);
    D.audit(byUser, 'track_link_create', 'operations', opCode);
    L = linkOf(opCode);
  }
  return L;
}
module.exports = { route, publicRoute, live, pathOf, savePoints, tooMany, ensureLink, linkOf, ACTIVE, LIVE_MIN, SEND_EVERY, TOKEN_RE };
