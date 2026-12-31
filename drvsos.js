'use strict';
// 2026-12-15 (بند من محمد عبر main): زرار طوارئ السواق — شق السيرفر.
// تنبيه واحد = صف driver_sos + حادث مفتوح في incidents + بلاغ + صفوف action_log، وتوزيع فوري على
// الأوبريشن ومالك العربية والوكيل. الموقع بيتحدّث كل دقيقة لحد الإقفال (driver_sos_points).
// تنبيه وصل متأخر يُحفظ بوقت الجهاز الأصلي ومعلّم late. تنبيه من غير رد 5 دقائق يُرفع للمالك والإدارة.
const D = require('./db');
const AL = require('./actionlog');

const LATE_SECONDS = 120;      // أكتر من دقيقتين بين وقت الجهاز ووقت الوصول = متأخر
// 2026-12-15 (قرار محمد): تصعيد على مرحلتين — 120 ثانية تنبيه تاني للمالك والأدمن + إشعار العميل،
// و300 ثانية الحالة تبقى «حرجة» وتجلس أعلى الداشبورد. التوقيتان إعداد في النظام لا أرقام في الكود.
const ESC_DEF = { stage1_seconds: 120, stage2_seconds: 300 };
function escCfg() {
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:14' }); S = {}; }
  const n = (v, d) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : d; };
  return { s1: n(S.sos_escalate1_seconds, ESC_DEF.stage1_seconds), s2: n(S.sos_escalate2_seconds, ESC_DEF.stage2_seconds) };
}
// عميل النقلة: النقلة بتشاور على العرض، والعرض فيه العميل
function clientOf(opCode) {
  try {
    const o = D.db.prepare('SELECT offer FROM operations WHERE code=?').get(String(opCode || ''));
    if (!o || !o.offer) return '';
    const f = D.db.prepare('SELECT client FROM offers WHERE code=?').get(String(o.offer));
    return f && f.client ? String(f.client) : '';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:25' }); return ''; }
}
function incidentNote(code, line) {
  try {
    const r = D.db.prepare('SELECT details FROM incidents WHERE code=?').get(String(code || ''));
    if (!r) return;
    const d = String(r.details || '');
    D.db.prepare('UPDATE incidents SET details=?, updated_at=? WHERE code=?').run((d ? d + '\n' : '') + line, D.now(), String(code));
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:33' }); }
}
const STALE_POINT_MINUTES = 3; // لا نقطة موقع جديدة 3 دقائق والتنبيه مفتوح = تنبيه لغرفة التشغيل
const STATUS = { open: 'مفتوح', acked: 'تم الرد عليه', escalated: 'مصعّد', critical: 'حرج', closed: 'مقفول' };

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS driver_sos(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, driver TEXT, driver_name TEXT, user_id INTEGER,
    op TEXT, truck TEXT, owner_party TEXT, agent TEXT, lat TEXT, lng TEXT,
    device_at TEXT, arrived_at TEXT, late INTEGER NOT NULL DEFAULT 0, late_by_seconds INTEGER NOT NULL DEFAULT 0,
    note TEXT, status TEXT NOT NULL DEFAULT 'open', incident TEXT, report TEXT,
    ack_by TEXT, ack_at TEXT, escalated_at TEXT, stale_notified_at TEXT,
    closed_by TEXT, closed_at TEXT, close_note TEXT,
    last_lat TEXT, last_lng TEXT, last_point_at TEXT, points_count INTEGER NOT NULL DEFAULT 0,
    is_test INTEGER NOT NULL DEFAULT 0, created_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS driver_sos_points(
    id INTEGER PRIMARY KEY AUTOINCREMENT, sos INTEGER NOT NULL, lat TEXT, lng TEXT, accuracy TEXT,
    device_at TEXT, arrived_at TEXT, source TEXT, created_at TEXT)`);
  for (const c of [['escalated2_at', 'TEXT'], ['escalated2_by', 'TEXT']]) { try { D.db.exec('ALTER TABLE driver_sos ADD COLUMN ' + c[0] + ' ' + c[1]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:51' }); } }
  D.db.exec('CREATE INDEX IF NOT EXISTS driver_sos_open ON driver_sos(status)');
  D.db.exec('CREATE INDEX IF NOT EXISTS driver_sos_points_sos ON driver_sos_points(sos)');
}
try { ensure(); } catch (e) { console.error('drvsos ensure:', e && e.message); }

const iso = (ms) => new Date(ms).toISOString();
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const geoOk = (lat, lng) => lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 300);

// وقت الجهاز: ISO أو epoch (ثواني/مللي). إن لم يكن معقولًا (مستقبل أو أقدم من 7 أيام) نرجع لوقت الوصول
function deviceTime(v, nowMs) {
  let ms = null;
  if (typeof v === 'number' && Number.isFinite(v)) ms = v > 1e12 ? v : (v > 1e9 ? v * 1000 : null);
  else if (typeof v === 'string' && v.trim()) { const t = Date.parse(v.trim()); if (Number.isFinite(t)) ms = t; }
  if (ms == null) return { ms: nowMs, given: false };
  if (ms > nowMs + 5 * 60000) return { ms: nowMs, given: false };
  if (ms < nowMs - 7 * 24 * 3600000) return { ms: nowMs, given: false };
  return { ms: ms, given: true };
}

function nextCode() {
  const y = new Date().getUTCFullYear();
  const n = D.db.prepare("SELECT COUNT(*) c FROM driver_sos WHERE code LIKE ?").get('SOS-' + y + '-%').c + 1;
  let c = 'SOS-' + y + '-' + String(n).padStart(4, '0');
  while (D.db.prepare('SELECT 1 FROM driver_sos WHERE code=?').get(c)) { c = 'SOS-' + y + '-' + String(++n).padStart(4, '0'); }
  return c;
}

// توزيع: أوبريشن + إدارة تشغيل + مالك العربية + الوكيل
function targets(truckCode, test) {
  const N = require('./notify');
  const ids = new Set();
  try { for (const id of N.staff(['operations', 'ops_mgr', 'admin'])) ids.add(id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:85' }); }
  let ownerParty = '', agentCode = '';
  try {
    const t = truckCode ? D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(truckCode)) : null;
    if (t) {
      ownerParty = String(t.owner1 || t.owner2 || t.owner || '').trim();
      agentCode = String(t.agent || '').trim();
      if (!agentCode) {   // 2026-12-15: الوكيل المفعّل على الشاحنة في truck_agents، لا بالضرورة في عمود trucks.agent
        try { const ta = D.db.prepare("SELECT agent FROM truck_agents WHERE truck=? AND status='active' ORDER BY id DESC LIMIT 1").get(String(truckCode)); if (ta && ta.agent) agentCode = String(ta.agent); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:93' }); }
      }
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:96' }); }
  try { if (ownerParty) for (const id of N.party(ownerParty)) ids.add(id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:97' }); }
  try { if (agentCode) for (const id of N.party(agentCode)) ids.add(id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:98' }); }
  return { ids: Array.from(ids), ownerParty: ownerParty, agent: agentCode };
}

function escalateTargets() {
  const N = require('./notify');
  const ids = new Set();
  try { for (const id of N.staff(['admin', 'executive', 'owner', 'ops_mgr'])) ids.add(id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:105' }); }
  return Array.from(ids);
}

function logAct(action, driverCode, sos, extra) {
  try {
    AL.log({ action: action, entity: 'drivers', entity_id: String(driverCode || ''), detail: clean((extra && extra.detail) || '', 400) || null, after: Object.assign({ sos: sos && sos.code, op: sos && sos.op, status: sos && sos.status }, (extra && extra.after) || {}), before: (extra && extra.before) || null, username: (extra && extra.by) || 'system:drvsos', role: (extra && extra.role) || 'system', surface: (extra && extra.surface) || 'app', ip: (extra && extra.ip) || '-', request_id: (extra && extra.requestId) || ('sos-' + (sos && sos.code)) });
  } catch (e) { console.error('sos action_log:', e && e.message); }
}

// إنشاء التنبيه (من تطبيق السواق)
function create(o) {
  ensure();
  const nowMs = Date.now(); const now = iso(nowMs);
  const u = o.u || {}; const d = o.d || {}; const cur = o.cur || null; const b = o.b || {};
  const test = b.test === true || b.test === 1;
  const dt = deviceTime(b.at != null ? b.at : b.device_at, nowMs);
  const lateBy = Math.max(0, Math.round((nowMs - dt.ms) / 1000));
  const late = dt.given && lateBy > LATE_SECONDS ? 1 : 0;
  const lat = num(b.lat), lng = num(b.lng);
  const hasGeo = geoOk(lat, lng);
  const note = clean(b.reason != null ? b.reason : b.note, 500);
  const code = nextCode();
  const truck = cur ? String(cur.truck || '') : '';
  const T = targets(truck, test);
  const place = hasGeo ? lat.toFixed(5) + ',' + lng.toFixed(5) : '';
  const title = (test ? 'اختبار: ' : '') + 'استغاثة سائق' + (d.name ? ' — ' + clean(d.name, 60) : '');
  const details = (test ? 'اختبار — ' : '') + 'استغاثة من تطبيق السائق' + (cur ? ' — رحلة ' + cur.code : ' — لا توجد رحلة جارية')
    + (note ? '. السبب: ' + note : '.') + (hasGeo ? ' الموقع: https://maps.google.com/?q=' + place : ' الموقع ما اتبعتش.')
    + (late ? ' (وصل متأخر ' + Math.round(lateBy / 60) + ' دقيقة — وقت الجهاز ' + iso(dt.ms) + ')' : '')
    + (test ? ' [صف اختبار — 2026-12-15]' : '');

  // 1) صف التنبيه
  const ins = D.db.prepare(`INSERT INTO driver_sos(code,driver,driver_name,user_id,op,truck,owner_party,agent,lat,lng,
    device_at,arrived_at,late,late_by_seconds,note,status,last_lat,last_lng,last_point_at,points_count,is_test,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, String(d.code || ''), clean(d.name, 120), u.id || null,
    cur ? String(cur.code) : null, truck || null, T.ownerParty || null, T.agent || null,
    hasGeo ? String(lat) : null, hasGeo ? String(lng) : null, iso(dt.ms), now, late, lateBy, note || null, 'open',
    hasGeo ? String(lat) : null, hasGeo ? String(lng) : null, hasGeo ? now : null, hasGeo ? 1 : 0, test ? 1 : 0, now);
  const sosId = Number(ins.lastInsertRowid);
  if (hasGeo) { try { D.db.prepare('INSERT INTO driver_sos_points(sos,lat,lng,accuracy,device_at,arrived_at,source,created_at) VALUES(?,?,?,?,?,?,?,?)').run(sosId, String(lat), String(lng), b.accuracy != null ? String(num(b.accuracy) ?? '') : null, iso(dt.ms), now, 'sos', now); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:145' }); } }

  // 2) حادث مفتوح في incidents (السجل الذي يبقى مع النقلة والسائق)
  let incident = null;
  try {
    incident = D.insert('incidents', { type: 'طوارئ سائق', severity: 'جسيم', status: 'مفتوح', title: title, operation: cur ? String(cur.code) : '', party: String(d.code || ''), details: details, reported_by: u.username || d.code, lat: hasGeo ? String(lat) : '', lng: hasGeo ? String(lng) : '', date: now.slice(0, 10) }, u.username || 'system');
  } catch (e) { console.error('sos incident:', e && e.message); }
  try { D.db.prepare('UPDATE driver_sos SET incident=? WHERE id=?').run(incident || null, sosId); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:152' }); }

  //   3) بلاغ (المسار الذي تقرأه شاشة البلاغات)
  let report = null;
  try { report = require('./report').create({ type: 'SOS استغاثة سائق', name: d.name || d.code, phone: d.phone || '', operation: cur ? cur.code : '', place: place, details: details, ip: o.ip || '', ua: o.ua || '' }); } catch (e) { console.error('sos report:', e && e.message); }
  try { D.db.prepare('UPDATE driver_sos SET report=? WHERE id=?').run(report || null, sosId); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:157' }); }

  // 4) توزيع فوري (في الاختبار: بنحسب المستلمين ومش بنبعت)
  let sent = 0;
  const row = D.db.prepare('SELECT * FROM driver_sos WHERE id=?').get(sosId);
  // TG-04: الاستغاثة كمان على تليجرام غرفة التحكم — مش إشعارات التطبيقات بس
  try { require('./sosalarm').send(row, 'open'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:163' }); try { require('./notifyfail').record({ module: 'drvsos.tg_open', ref: 'sos-' + code }, e); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:163' }); } }
  if (!test && T.ids.length) {
    try {
      sent = require('./notify').notify(T.ids, { title: '🚨 ' + title, body: (require('./notifytext').cleanName(d.name || '') || 'سواق') + (cur ? ' · ' + require('./notifytext').tripLabel(cur).ar : ' · بدون رحلة') + ' · ' + code + (late ? ' · وصل متأخر' : '') + (hasGeo ? ' · موقع مباشر' : ''), url: '/staff/#/sos/' + encodeURIComponent(code), tag: 'sos-' + code , type: 'sos'});
    } catch (e) { console.error('sos notify:', e && e.message); }
  }

  // 5) سجل
  logAct('sos_open', d.code, row, { by: u.username || d.code, role: u.role || 'driver', surface: 'driver-app', ip: o.ip || '-', detail: 'تنبيه طوارئ ' + code + (cur ? ' على النقلة ' + cur.code : ' بدون نقلة') + (late ? ' — وصل متأخر ' + lateBy + ' ثانية' : '') + (hasGeo ? ' — إحداثيات ' + place : ' — بدون إحداثيات') });
  try { D.audit(u.username || d.code, 'driver_sos', 'drivers', d.code, { sos: code, incident: incident, report: report, trip: cur ? cur.code : null, late: late, geo: hasGeo }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:172' }); }

  return { ok: true, code: code, id: sosId, incident: incident, report: report, report_code: report || null, driver_code: report || code, late: !!late, late_by_seconds: lateBy, device_at: iso(dt.ms), arrived_at: now, geo: hasGeo, status: 'open',
    targets: T.ids.length, targets_sent: sent, test: test, whatsapp: String(D.getSettings().emergency_whatsapp || '').replace(/\D/g, '') };
}

// تحديث الموقع كل دقيقة (من التطبيق) لحد الإقفال
function ping(u, d, body) {
  ensure();
  const nowMs = Date.now(); const now = iso(nowMs);
  const open = D.db.prepare("SELECT * FROM driver_sos WHERE driver=? AND status<>'closed' ORDER BY id DESC LIMIT 1").get(String(d.code || ''));
  if (!open) return { ok: false, why: 'لا يوجد تنبيه مفتوح' };
  const list = Array.isArray(body && body.points) ? body.points.slice(0, 60) : [body || {}];
  let saved = 0;
  for (const p of list) {
    const lat = num(p.lat != null ? p.lat : p.latitude), lng = num(p.lng != null ? p.lng : p.longitude);
    if (!geoOk(lat, lng)) continue;
    const dt = deviceTime(p.at != null ? p.at : p.ts, nowMs);
    try { D.db.prepare('INSERT INTO driver_sos_points(sos,lat,lng,accuracy,device_at,arrived_at,source,created_at) VALUES(?,?,?,?,?,?,?,?)').run(open.id, String(lat), String(lng), p.accuracy != null ? String(num(p.accuracy) ?? '') : null, iso(dt.ms), now, 'ping', now); saved++; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:190' }); }
    try { D.db.prepare('UPDATE driver_sos SET last_lat=?,last_lng=?,last_point_at=?,points_count=points_count+1 WHERE id=?').run(String(lat), String(lng), now, open.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:191' }); }
  }
  return { ok: true, sos: open.code, saved: saved, every: 60 };
}

function mine(u, driverCode) {
  ensure();
  const rows = D.db.prepare('SELECT * FROM driver_sos WHERE driver=? ORDER BY id DESC LIMIT 10').all(String(driverCode || ''));
  const open = rows.find(r => r.status !== 'closed') || null;
  const roleAr = (rc) => { try { return require('./meta').ROLES[rc] || rc; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:200' }); return rc; } };
  const handlerOf = (r) => {   // 2026-12-15: الاسم والدور حقول منفصلة — التطبيق بيترجم الدور حسب لغة الواجهة
    if (!r || !r.ack_by) return { name: null, role: null, text: null };
    let name = String(r.ack_by), role = null;
    try { const au = D.db.prepare('SELECT name, role FROM users WHERE username=?').get(String(r.ack_by)); if (au) { name = au.name || String(r.ack_by); role = au.role || null; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:204' });}
    return { name: name, role: role, text: name + (role ? ' · ' + roleAr(role) : '') };
  };
  const view = (r) => Object.assign({ handled_by_name: handlerOf(r).name, handled_by_role: handlerOf(r).role, handled_by: handlerOf(r).text }, { code: r.code, status: r.status, status_ar: STATUS[r.status] || r.status, op: r.op || null, incident: r.incident || null,
    device_at: r.device_at, arrived_at: r.arrived_at, late: !!r.late, late_by_seconds: r.late_by_seconds || 0,
    lat: r.last_lat || r.lat, lng: r.last_lng || r.lng, last_point_at: r.last_point_at, points: r.points_count || 0,
    ack_by: r.ack_by || null, ack_at: r.ack_at || null, escalated_at: r.escalated_at || null, closed_at: r.closed_at || null });
  return { open: open ? view(open) : null, history: rows.filter(r => r.status === 'closed').slice(0, 5).map(view), every: 60 };
}

function ack(code, user) {
  ensure();
  const r = D.db.prepare('SELECT * FROM driver_sos WHERE code=?').get(String(code || ''));
  if (!r) { const e = new Error('التنبيه غير موجود'); e.status = 404; throw e; }
  if (r.status === 'closed') { const e = new Error('التنبيه مقفول بالفعل'); e.status = 400; throw e; }
  if (r.ack_at) return { ok: true, already: true, code: r.code, ack_by: r.ack_by, ack_at: r.ack_at };
  const now = iso(Date.now());
  D.db.prepare("UPDATE driver_sos SET ack_by=?,ack_at=?,status=CASE WHEN status='open' THEN 'acked' ELSE status END WHERE id=?").run(String((user && user.username) || 'system'), now, r.id);
  logAct('sos_ack', r.driver, r, { by: (user && user.username) || 'system', role: (user && user.role) || 'staff', surface: 'dashboard', detail: 'رد على تنبيه الطوارئ ' + r.code + ' خلال ' + Math.round((Date.parse(now) - Date.parse(r.arrived_at)) / 1000) + ' ثانية' });
  try { require('./notify').notify(escalateTargets(), { title: 'اترد على استغاثة' + (r.op ? ' — ' + require('./notifytext').tripLabelByCode(r.op).ar : ''), body: 'غرفة التشغيل ردّت على التنبيه — لا تصعيد.', url: '/staff/#/sos/' + encodeURIComponent(r.code), tag: 'sosack-' + r.code , type: 'sos'}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:223' }); require('./notifyfail').record({ module: 'drvsos.ack', ref: 'sosack-' + r.code }, e); }
  return { ok: true, code: r.code, ack_by: (user && user.username) || 'system', ack_at: now };
}

function close(code, user, note) {
  ensure();
  const r = D.db.prepare('SELECT * FROM driver_sos WHERE code=?').get(String(code || ''));
  if (!r) { const e = new Error('التنبيه غير موجود'); e.status = 404; throw e; }
  if (r.status === 'closed') return { ok: true, already: true, code: r.code, closed_at: r.closed_at };
  const now = iso(Date.now()); const why = clean(note, 400);
  D.db.prepare("UPDATE driver_sos SET status='closed',closed_by=?,closed_at=?,close_note=? WHERE id=?").run(String((user && user.username) || 'system'), now, why || null, r.id);
  if (r.incident) { try { D.update('incidents', r.incident, { status: (why ? 'تم الحل' : 'مغلق بدون حل'), closed_by: (user && user.username) || 'system', closed_at: now, resolution: why || 'اتقفل من شاشة الطوارئ' }, (user && user.username) || 'system'); } catch (e) { console.error('sos incident close:', e && e.message); } }
  logAct('sos_close', r.driver, Object.assign({}, r, { status: 'closed' }), { by: (user && user.username) || 'system', role: (user && user.role) || 'staff', surface: 'dashboard', detail: 'إقفال تنبيه الطوارئ ' + r.code + (why ? ' — ' + why : '') + ' (بعد ' + Math.round((Date.parse(now) - Date.parse(r.arrived_at)) / 60000) + ' دقيقة)' });
  try { const N = require('./notify'); const ids = targets(r.truck, false).ids; if (ids.length) N.notify(ids, { title: 'اتقفل تنبيه طوارئ' + (r.op ? ' — ' + require('./notifytext').tripLabelByCode(r.op).ar : ''), body: (require('./notifytext').cleanName(r.driver_name || '') || 'سواق') + (r.op ? ' · ' + require('./notifytext').tripLabelByCode(r.op).ar : '') + (why ? ' · ' + why : ''), url: '/staff/#/sos/' + encodeURIComponent(r.code), tag: 'sosclose-' + r.code , type: 'sos'}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:236' }); require('./notifyfail').record({ module: 'drvsos.close', ref: 'sosclose-' + r.code }, e); }
  return { ok: true, code: r.code, closed_at: now, closed_by: (user && user.username) || 'system' };
}

// كل دقيقة: تصعيد من لم يردّ 5 دقائق + تنبيه إن توقف إرسال الموقع
function sweep() {
  ensure();
  const nowMs = Date.now(); const cfg = escCfg();
  const out = { stage1: [], stage2: [], stale: [] };
  const open = D.db.prepare("SELECT * FROM driver_sos WHERE status IN ('open','acked','escalated','critical') ORDER BY id").all();
  for (const r of open) {
    const ageSec = Math.round((nowMs - Date.parse(r.arrived_at)) / 1000);
    const acked = !!r.ack_at;
    // المرحلة ١: تنبيه تاني للمالك والأدمن + إشعار العميل
    if (!acked && ageSec >= cfg.s1 && !r.escalated_at) {
      const now = iso(nowMs);
      const ids = escalateTargets();
      const cli = clientOf(r.op);
      const cliIds = cli ? require('./notify').party(cli) : [];
      let sent = 0;
      try { if (!D.isTestVal(r.is_test) && ids.length) sent = require('./notify').notify(ids, { title: '⬆️ استغاثة بلا رد' + (r.op && require('./notifytext').tripLabelByCode(r.op).has_route ? ' — ' + require('./notifytext').tripLabelByCode(r.op).ar : ''), body: (require('./notifytext').cleanName(r.driver_name || '') || 'سواق') + (r.op && require('./notifytext').tripLabelByCode(r.op).has_route ? ' · ' + require('./notifytext').tripLabelByCode(r.op).ar : '') + ' — لا يوجد رد خلال ' + Math.round(ageSec) + ' ثانية. محتاج تدخل فوري.', url: '/staff/#/sos/' + encodeURIComponent(r.code), tag: 'sos1-' + r.code , type: 'sos'}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:256' }); require('./notifyfail').record({ module: 'drvsos.escalate1', ref: 'sos1-' + r.code }, e); }
      try { if (!D.isTestVal(r.is_test) && cliIds.length) require('./notify').notify(cliIds, { title: 'تنبيه على شحنتك ' + (r.op || ''), body: 'في تنبيه طوارئ على الشحنة ' + (r.op || '') + ' ولا يوجد رد من الشركة حتى الآن. والشركة تتابع.', url: '/client/#/shipment/' + encodeURIComponent(r.op || ''), tag: 'soscli-' + r.code , type: 'trip'}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:257' }); require('./notifyfail').record({ module: 'drvsos.client', ref: 'soscli-' + r.code }, e); }
      D.db.prepare("UPDATE driver_sos SET escalated_at=? WHERE id=?").run(now, r.id);
      try { require('./sosalarm').send(Object.assign({}, r, { status: 'escalated' }), 'stage1', { extra: 'بلا رد ' + Math.round(ageSec) + ' ثانية' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:259' }); try { require('./notifyfail').record({ module: 'drvsos.tg_s1', ref: 'sos1-' + r.code }, e); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:259' }); } }
      const line = '[' + now + '] تصعيد ١ — بلا رد ' + ageSec + ' ثانية · اتبعت لـ' + (ids.length) + ' من الإدارة/المالك' + (cliIds.length ? ' + عميل ' + cli : '') + ' · إشعارات مرسلة ' + sent;
      incidentNote(r.incident, line);
      logAct('sos_escalate_1', r.driver, Object.assign({}, r, { status: r.status }), { by: 'system:sweep', role: 'system', surface: 'server', detail: line });
      out.stage1.push(r.code);
    }
    // المرحلة ٢: الحالة «حرجة»
    if (!acked && ageSec >= cfg.s2 && !r.escalated2_at) {
      const now = iso(nowMs);
      const ids = escalateTargets();
      let sent = 0;
      try { if (!D.isTestVal(r.is_test) && ids.length) sent = require('./notify').notify(ids, { title: '🚨 حرجة: استغاثة بلا رد' + (r.op && require('./notifytext').tripLabelByCode(r.op).has_route ? ' — ' + require('./notifytext').tripLabelByCode(r.op).ar : ''), body: (require('./notifytext').cleanName(r.driver_name || '') || 'سواق') + (r.op && require('./notifytext').tripLabelByCode(r.op).has_route ? ' · ' + require('./notifytext').tripLabelByCode(r.op).ar : '') + ' — ' + Math.round(ageSec) + ' ثانية بلا رد. الحادث اتصعّد لحرج.', url: '/staff/#/sos/' + encodeURIComponent(r.code), tag: 'sos2-' + r.code , type: 'sos'}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:270' }); require('./notifyfail').record({ module: 'drvsos.escalate2', ref: 'sos2-' + r.code }, e); }
      D.db.prepare("UPDATE driver_sos SET status='critical', escalated2_at=? WHERE id=?").run(now, r.id);
      try { require('./sosalarm').send(Object.assign({}, r, { status: 'critical' }), 'stage2', { extra: Math.round(ageSec) + ' ثانية بلا رد — الحادث اتصعّد لحرج' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:272' }); try { require('./notifyfail').record({ module: 'drvsos.tg_s2', ref: 'sos2-' + r.code }, e); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:272' }); } }
      const line = '[' + now + '] تصعيد ٢ — الحالة حرجة بعد ' + ageSec + ' ثانية بلا رد · اتبعت لـ' + ids.length + ' · إشعارات مرسلة ' + sent;
      incidentNote(r.incident, line);
      logAct('sos_escalate_2', r.driver, Object.assign({}, r, { status: 'critical' }), { by: 'system:sweep', role: 'system', surface: 'server', detail: line });
      out.stage2.push(r.code);
    }
    // الموقع واقف
    const lastPoint = r.last_point_at ? Date.parse(r.last_point_at) : 0;
    const staleMin = lastPoint ? (nowMs - lastPoint) / 60000 : ageSec / 60;
    if (staleMin >= STALE_POINT_MINUTES && !r.stale_notified_at) {
      const now = iso(nowMs);
      D.db.prepare('UPDATE driver_sos SET stale_notified_at=? WHERE id=?').run(now, r.id);
      try { const ids = require('./notify').staff(['operations', 'ops_mgr']); if (!D.isTestVal(r.is_test) && ids.length) require('./notify').notify(ids, { title: 'موقع التنبيه واقف' + (r.op && require('./notifytext').tripLabelByCode(r.op).has_route ? ' — ' + require('./notifytext').tripLabelByCode(r.op).ar : ''), body: 'مفيش إحداثيات جديدة من ' + Math.round(staleMin) + ' دقيقة — اتصل بالسواق.', url: '/staff/#/sos/' + encodeURIComponent(r.code), tag: 'sosstale-' + r.code , type: 'sos'}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:284' }); require('./notifyfail').record({ module: 'drvsos.stale', ref: 'sosstale-' + r.code }, e); }
      try { require('./sosalarm').send(r, 'stale', { extra: 'مفيش إحداثيات جديدة من ' + Math.round(staleMin) + ' دقيقة' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:285' }); try { require('./notifyfail').record({ module: 'drvsos.tg_stale', ref: 'sosstale-' + r.code }, e); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:285' }); } }
      out.stale.push(r.code);
    }
  }
  return out;
}

function list(q) {
  ensure();
  const status = String((q && q.status) || 'open');
  const lim = Math.min(200, Number((q && q.limit) || 50));
  const rows = status === 'all' ? D.db.prepare("SELECT * FROM driver_sos ORDER BY CASE status WHEN 'critical' THEN 0 WHEN 'escalated' THEN 1 ELSE 2 END, id DESC LIMIT ?").all(lim)
    : D.db.prepare("SELECT * FROM driver_sos WHERE status IN ('open','acked','escalated','critical') ORDER BY CASE status WHEN 'critical' THEN 0 WHEN 'escalated' THEN 1 ELSE 2 END, id DESC LIMIT ?").all(lim);
  return { count: rows.length, rows: rows.map(r => ({ code: r.code, driver: r.driver, driver_name: r.driver_name, op: r.op, truck: r.truck, owner: r.owner_party, agent: r.agent,
    status: r.status, status_ar: STATUS[r.status] || r.status, critical: r.status === 'critical', escalated_at: r.escalated_at, escalated2_at: r.escalated2_at, late: !!r.late, late_by_seconds: r.late_by_seconds, device_at: r.device_at, arrived_at: r.arrived_at,
    ack_by: r.ack_by, ack_at: r.ack_at, escalated_at: r.escalated_at, incident: r.incident, report: r.report,
    lat: r.last_lat || r.lat, lng: r.last_lng || r.lng, last_point_at: r.last_point_at, points: r.points_count, is_test: require('./db').isTestVal(r.is_test), closed_at: r.closed_at })) };
}

function points(code, limit) {
  ensure();
  const r = D.db.prepare('SELECT id FROM driver_sos WHERE code=?').get(String(code || ''));
  if (!r) return { code: code, points: [] };
  return { code: code, points: D.db.prepare('SELECT lat,lng,device_at,arrived_at,source FROM driver_sos_points WHERE sos=? ORDER BY id DESC LIMIT ?').all(r.id, Math.min(500, Number(limit) || 120)).reverse() };
}

// مسارات الداشبورد: /api/sos ... (أدوار التشغيل والإدارة والمالك)
const VIEW_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'owner', 'fleet_mgr'];
async function route(o) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = o;   // 2026-12-15: res/url/req كانوا ناقصين من الـdestructure — كل مسارات /api/sos كانت بترمي 500
  if (p[0] !== 'sos') return false;
  if (VIEW_ROLES.indexOf(u.role) < 0 && !(u.role === 'portal')) return false;
  if (u.role === 'portal') {   // مالك/وكيل: يشوف تنبيهات عربيته هو بس
    const rows = D.db.prepare("SELECT * FROM driver_sos WHERE (owner_party=? OR agent=?) AND status<>'closed' ORDER BY id DESC LIMIT 50").all(String(u.party || ''), String(u.party || ''));
    if (method === 'GET' && !p[1]) return send(res, 200, { count: rows.length, rows: rows.map(r => ({ code: r.code, driver_name: r.driver_name, op: r.op, status: r.status, late: !!r.late, lat: r.last_lat || r.lat, lng: r.last_lng || r.lng, last_point_at: r.last_point_at })) }), true;
    return false;
  }
  if (method === 'GET' && !p[1]) return send(res, 200, list({ status: o.url && o.url.searchParams.get('status'), limit: o.url && o.url.searchParams.get('limit') })), true;
  if (method === 'GET' && p[1] && p[2] === 'points') return send(res, 200, points(decodeURIComponent(p[1]))), true;
  if (method === 'GET' && p[1]) {
    const r = D.db.prepare('SELECT * FROM driver_sos WHERE code=?').get(decodeURIComponent(p[1]));
    if (!r) throw nf('التنبيه غير موجود');
    let _ph = ''; try { const _d = D.db.prepare('SELECT phone FROM drivers WHERE code=?').get(String(r.driver || '')); _ph = (_d && _d.phone) || ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:327' });}   // 2026-12-15: زرار اتصال حقيقي في شاشة الطوارئ
    return send(res, 200, Object.assign({}, r, { driver_phone: _ph, report_code: r.report || null, points: points(r.code).points, status_ar: STATUS[r.status] || r.status })), true;
  }
  if (method === 'POST' && p[1] && p[2] === 'ack') return send(res, 200, ack(decodeURIComponent(p[1]), u)), true;
  if (method === 'POST' && p[1] && p[2] === 'close') { let b = {}; try { b = (await readBody(o.req)) || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'drvsos.js:331' }); b = {}; } return send(res, 200, close(decodeURIComponent(p[1]), u, (b && b.note) || '')), true; }
  return false;
}

module.exports = { create, ping, mine, ack, close, sweep, list, points, route, ensure, escCfg, clientOf, STATUS, LATE_SECONDS, ESC_DEF };
