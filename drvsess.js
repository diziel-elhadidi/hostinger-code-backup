'use strict';
// EX-126 (قرار محمد 2026-12-12): جلسة قيادة من النبضات.
//   تبدأ   → أول نبضة والسواق على نقلة شغالة («جاهز» = فيه نبض)
//   تزيد   → بس وهو متحرك (سرعة محسوبة من المسافة/الزمن فوق حد صغير — الزحمة والوقوف مبيزوّدوش)
//   تقف    → لما العربية تقف، والوقت المتراكم **مبيتصفّرش**
//   تُقفل   → لا نبض 30 دقيقة (خرج من الجاهز) أو النقلة انتهت
//   تنبيهات → 4/6/8 ساعات من الإعدادات (settings.drv_alert_hours)، وكل تنبيه يُسجل في drv_session_alerts
const D = require('./db');

const MOVING_KMH = 5;        // أقل من ذلك = واقف
const MAX_GAP_SEC = 600;     // فجوة أكبر = لا بيانات، لا وقت شغل
const STALE_MIN = 30;        // لا نبض 30 دقيقة = الجلسة أُقفلت
const EARTH = 6371000;
const iso = (t) => new Date(t).toISOString();
const N = (v) => (v == null || v === '' || !Number.isFinite(+v)) ? 0 : +v;

function ensure() {
  D.db.prepare(`CREATE TABLE IF NOT EXISTS drv_sessions(id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL, username TEXT, driver TEXT, op TEXT,
    started_at TEXT, ended_at TEXT, last_ts INTEGER, last_lat REAL, last_lng REAL,
    moving_sec INTEGER NOT NULL DEFAULT 0, unknown_gap_minutes INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', end_reason TEXT, created_at TEXT)`).run();
  try { D.db.prepare('ALTER TABLE drv_sessions ADD COLUMN unknown_gap_minutes INTEGER NOT NULL DEFAULT 0').run(); } catch (e) { /* موجود */ }
  D.db.prepare(`CREATE TABLE IF NOT EXISTS drv_session_alerts(id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL, level INTEGER NOT NULL, at TEXT NOT NULL, moving_sec INTEGER,
    user_id INTEGER, driver TEXT, op TEXT, gap_sec INTEGER DEFAULT 0, notified INTEGER DEFAULT 0, UNIQUE(session_id, level))`).run();
  try { D.db.prepare('ALTER TABLE drv_session_alerts ADD COLUMN gap_sec INTEGER DEFAULT 0').run(); } catch (e) { /* موجود */ }
  D.db.prepare('CREATE INDEX IF NOT EXISTS drv_sessions_open ON drv_sessions(user_id, status)').run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS drv_sessions_op ON drv_sessions(op)').run();
}

function distM(lat1, lng1, lat2, lng2) {
  const r = (x) => x * Math.PI / 180;
  const dLat = r(lat2 - lat1), dLng = r(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
}

function alertHours() {
  let a = null; try { a = D.getSettings().drv_alert_hours; } catch (e) { a = null; }
  const list = (Array.isArray(a) ? a : String(a == null ? '' : a).split(',')).map(x => Number(x)).filter(x => x > 0);
  return list.length ? list.sort((x, y) => x - y) : [4, 6, 8];
}

function activeOp(driverCode) {
  if (!driverCode) return null;
  try { return D.db.prepare("SELECT code FROM operations WHERE driver=? AND status='جاري التنفيذ' ORDER BY id DESC LIMIT 1").get(String(driverCode)); } catch (e) { return null; }
}

function closeSession(id, why) {
  D.db.prepare("UPDATE drv_sessions SET status=?, ended_at=?, end_reason=? WHERE id=?").run('closed', iso(Date.now()), why || null, id);
}

function tick() {
  ensure();
  const now = Date.now();
  const levels = alertHours();
  const drvUsers = D.db.prepare("SELECT id, username, name, party FROM users WHERE active=1 AND (role='driver' OR id IN (SELECT user_id FROM drivers WHERE user_id IS NOT NULL))").all();   // 2026-12-15: المالك الذي يسوق عربيته له سجل سائق بحساب البوابة، فيجب أن يتابع نبضه أيضًا
  for (const u of drvUsers) {
    const last = D.db.prepare('SELECT lat,lng,ts FROM device_locs WHERE user_id=? ORDER BY ts DESC LIMIT 1').get(u.id);
    let s = D.db.prepare("SELECT * FROM drv_sessions WHERE user_id=? AND status='open'").get(u.id);
    if (!last) continue;
    if (now - Number(last.ts) > STALE_MIN * 60000) { if (s) closeSession(s.id, 'لا توجد نبضة'); continue; }
    const op = activeOp(u.party);
    if (!op) { if (s) closeSession(s.id, 'لا توجد نقلة عاملة'); continue; }
    if (s && String(s.op) !== String(op.code)) { closeSession(s.id, 'النقلة اتغيرت'); s = null; }
    if (!s) {
      // EX-126: الجلسة تبدأ من أول نبضة في آخر ١٢ ساعة (لا من آخر نبضة) حتى يلحق العدّاد النبضات التي فاتت
      const seed = D.db.prepare('SELECT lat,lng,ts FROM device_locs WHERE user_id=? AND ts>=? ORDER BY ts ASC LIMIT 1').get(u.id, now - 12 * 3600 * 1000) || last;
      D.db.prepare('INSERT INTO drv_sessions(user_id,username,driver,op,started_at,last_ts,last_lat,last_lng,moving_sec,status,created_at) VALUES(?,?,?,?,?,?,?,?,0,?,?)')
        .run(u.id, u.username, u.party || null, op.code, iso(Number(seed.ts)), Number(seed.ts), seed.lat, seed.lng, 'open', iso(now));
      s = D.db.prepare("SELECT * FROM drv_sessions WHERE user_id=? AND status='open'").get(u.id);
      if (!s) continue;
    }
    const pts = D.db.prepare('SELECT lat,lng,ts FROM device_locs WHERE user_id=? AND ts>? ORDER BY ts ASC LIMIT 5000').all(u.id, N(s.last_ts));
    let moving = N(s.moving_sec), gap = N(s.unknown_gap_minutes), lt = s.last_lat, ln = s.last_lng, lts = N(s.last_ts);
    for (const p of pts) {
      const dt = (Number(p.ts) - lts) / 1000;
      if (dt > 0 && dt <= MAX_GAP_SEC && lt != null && ln != null) { const kmh = (distM(lt, ln, p.lat, p.lng) / dt) * 3.6; if (kmh >= MOVING_KMH) moving += dt; }
      else if (dt > MAX_GAP_SEC) gap += Math.round(Math.min(dt, 6 * 3600) / 60);   // EX-126: لا بيانات = غير معروف، لا صفر — الفجوة تُسجل بالدقائق
      lt = p.lat; ln = p.lng; lts = Number(p.ts);
    }
    D.db.prepare('UPDATE drv_sessions SET moving_sec=?, unknown_gap_minutes=?, last_ts=?, last_lat=?, last_lng=? WHERE id=?').run(Math.round(moving), Math.round(gap), lts, lt, ln, s.id);
    // تنبيه الإجهاد بيستخدم الحركة + الفجوات (تفويت تنبيه أخطر من تنبيه بدري)؛ والتسعير بيستخدم الحركة بس
    const hrs = (moving + gap * 60) / 3600;
    for (const lvl of levels) {
      if (hrs < lvl) continue;
      const seen = D.db.prepare('SELECT 1 FROM drv_session_alerts WHERE session_id=? AND level=?').get(s.id, lvl);
      if (seen) continue;
      D.db.prepare('INSERT INTO drv_session_alerts(session_id,level,at,moving_sec,user_id,driver,op,gap_sec) VALUES(?,?,?,?,?,?,?,?)')
        .run(s.id, lvl, iso(now), Math.round(moving), u.id, u.party || null, s.op, Math.round(gap * 60));
      try {
        const NT = require('./notify');
        const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('operations','ops_mgr','admin','executive')").all().map(r => r.id);
        if (ids.length) NT.safe(() => NT.notify(ids, { title: `تنبيه ساعات قيادة: ${lvl} ساعة`, body: `السواق ${u.name || u.username} عدّى ${lvl} ساعة على النقلة ${s.op}. حركة ${(moving / 3600).toFixed(1)} ساعة + فجوات بلا بيانات ${(gap / 60).toFixed(1)} ساعة = ${(hrs).toFixed(1)} ساعة.`, url: '/staff/#/operations/' + s.op, tag: 'drv-' + s.id + '-' + lvl , type: 'trip'}));
      } catch (e) { /* التنبيه متسجل في الجدول حتى لو الإشعار فشل */ }
    }
  }
}

let timer = null;
function start() {
  if (timer) return;
  ensure();
  timer = setInterval(() => { try { tick(); } catch (e) { console.error('drvsess:', e.message); } }, 60 * 1000);
  if (timer.unref) timer.unref();
  setTimeout(() => { try { tick(); } catch (e) {} }, 15000).unref();
}

function view(limit) {
  ensure();
  const rows = D.db.prepare('SELECT * FROM drv_sessions ORDER BY id DESC LIMIT ?').all(Math.min(200, +limit || 50))
    .map(r => Object.assign({}, r, { moving_hours: +(N(r.moving_sec) / 3600).toFixed(2), gap_hours: +(N(r.unknown_gap_minutes) / 60).toFixed(2), eff_hours: +((N(r.moving_sec) + N(r.unknown_gap_minutes) * 60) / 3600).toFixed(2) }));
  const alerts = D.db.prepare('SELECT * FROM drv_session_alerts ORDER BY id DESC LIMIT 100').all();
  return { sessions: rows, alerts };
}

module.exports = { ensure, tick, start, view, alertHours, MOVING_KMH };
