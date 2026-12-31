'use strict';
// ============================================================================
// 2026-12-15 (عقد المشاركة — معتمد من محمد عبر main):
//   POST /api/share/start   · POST /api/share/ping · POST /api/share/stop · GET /api/share/mine
//   جداول: share_sessions (الجلسة) · share_views (لقطات الموقع لكل ping)
//   الجمهور مقفول على قاعدة من السيرفر: فيه نقلة → «الأوبريشن + أطراف النقلة»، من غير نقلة → «الأوبريشن بس».
//   المستخدم يقدر **يضيّق** للأوبريشن بس، وميقدرش يوسّع. أي توسيع قرار سيرفر.
//   GET /api/share/mine = المؤشر الثابت في التطبيق (جلسة شغالة ولا لأ).
//   GET /api/share/live (إضافة لازمة حتى يكون للجمهور معنى): الأوبريشن يرى الكل، والطرف يرى نقلاته فقط.
//   idempotency: ping يحترم Idempotency-Key (نفس المفتاح = نفس الرد، لا لقطة أخرى).
// ============================================================================
const D = require('./db');
const db = D.db;

const STATUS = { active: 'شغالة', stopped: 'متوقفة', expired: 'منتهية' };
const STALE_MS = 10 * 60 * 1000;          // مشاركة من غير ping ١٠ دقايق = منتهية
const OPS_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'fleet_mgr'];
const SELF_ROLES = ['driver', 'agent'];
let ready = false;

function ensure() {
  if (ready) return;
  db.exec(`CREATE TABLE IF NOT EXISTS share_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE, user_id INTEGER, username TEXT, role TEXT, op TEXT,
    audience TEXT, status TEXT, started_at TEXT, last_ping_at TEXT,
    last_lat TEXT, last_lng TEXT, last_acc TEXT, pings INTEGER DEFAULT 0,
    stopped_at TEXT, stop_reason TEXT, is_test INTEGER DEFAULT 0)`);
  db.exec(`CREATE TABLE IF NOT EXISTS share_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    share INTEGER NOT NULL, user_id INTEGER, at TEXT, lat TEXT, lng TEXT, acc TEXT, source TEXT)`);
  db.exec('CREATE INDEX IF NOT EXISTS share_views_s ON share_views(share, id)');
  ready = true;
}

const now = () => D.now();
const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
const num = (v) => NI.toNum(v);
const geoOk = (lat, lng) => lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const isOwner = (u) => { try { return require('./itperms').isOwner(u); } catch (e) { return false; } };
function nextCode() {
  const y = new Date().getFullYear();
  const r = db.prepare("SELECT code FROM share_sessions WHERE code LIKE ? ORDER BY id DESC LIMIT 1").get('SH-' + y + '-%');
  const n = r ? (Number(String(r.code).split('-')[2]) || 0) + 1 : 1;
  return 'SH-' + y + '-' + String(n).padStart(4, '0');
}
function ageSec(iso) { const t = Date.parse(iso || ''); return isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null; }

// الجلسة تُقفل تلقائيًا إن توقفت عن الإرسال
function fresh(row) {
  if (!row) return row;
  if (row.status === 'active' && ageSec(row.last_ping_at || row.started_at) > STALE_MS / 1000) {
    try { db.prepare("UPDATE share_sessions SET status='expired' WHERE id=? AND status='active'").run(row.id); } catch (e) {}
    row.status = 'expired';
  }
  return row;
}
const activeOf = (userId) => fresh(db.prepare("SELECT * FROM share_sessions WHERE user_id=? AND status='active' ORDER BY id DESC LIMIT 1").get(userId) || null);
const byCode = (code) => fresh(db.prepare('SELECT * FROM share_sessions WHERE code=?').get(String(code || '')) || null);

function view(s, u) {
  if (!s) return null;
  const canOps = OPS_ROLES.includes(String(u && u.role || '')) || isOwner(u);
  return {
    code: s.code, status: s.status, status_ar: STATUS[s.status] || s.status, op: s.op || null,
    audience: s.audience, audience_ar: s.audience === 'ops+parties' ? 'الأوبريشن + أطراف النقلة' : 'الأوبريشن بس',
    started_at: s.started_at, last_ping_at: s.last_ping_at || null, pings: s.pings || 0,
    lat: s.last_lat != null ? +s.last_lat : null, lng: s.last_lng != null ? +s.last_lng : null, acc: s.last_acc != null ? +s.last_acc : null,
    age_seconds: ageSec(s.last_ping_at || s.started_at),
    stopped_at: s.stopped_at || null, stop_reason: s.stop_reason || null,
    mine: !!(u && u.id === s.user_id),
    //     ما يستطيع المستخدم عمله على الجلسة — حتى يعرض التطبيق فعلًا حقيقيًا
    can: { ping: !!(u && u.id === s.user_id) && s.status === 'active', stop: !!(u && u.id === s.user_id) && s.status === 'active', view: !!(u && u.id === s.user_id) || canOps }
  };
}

// مين يشوف جلسة معينة
function canSee(u, s) {
  if (!u || !s) return false;
  if (u.id === s.user_id) return true;
  if (OPS_ROLES.includes(String(u.role || '')) || isOwner(u)) return true;
  if (s.audience !== 'ops+parties' || !s.op) return false;
  if (String(u.role || '') !== 'portal') return false;
  try {
    const o = D.getRow('operations', s.op); if (!o) return false;
    const off = D.getRow('offers', o.offer) || {};
    const mine = String(u.party || '');
    if (!mine) return false;
    return [off.client, o.client, o.supplier_snap, o.owner1_snap, o.owner2_snap, o.agent, o.broker].some(x => String(x || '') === mine);
  } catch (e) { return false; }
}

function logAct(action, s, u, extra) {
  try {
    require('./actionlog').log(Object.assign({
      action: action, entity: 'share_sessions', entity_id: s.code,
      before: { status: s.status, audience: s.audience }, after: { status: s.status },
      detail: 'مشاركة حية ' + s.code + (s.op ? ' على النقلة ' + s.op : ' بدون نقلة') + ' — ' + (STATUS[s.status] || s.status),
      username: (u && u.username) || 'system', role: (u && u.role) || 'system', surface: 'app', ip: extra && extra.ip || '-', request_id: 'share-' + s.id
    }, extra && extra.after ? { after: extra.after } : {}));
  } catch (e) {}
}

// UI-013 (٢٨ ديسمبر): تطبيق العميل بيشارك موقعه على نقلته من مساره portal/shipments/:code/share.
//   نفس جلسات المشاركة الحية (share_sessions) — تنفيذ واحد، والفرق بس في مين مسموح له.
//   قبل كده المسارين ماكانش لهم handler خالص، فزرار المشاركة في التطبيق ماكانش بيعمل حاجة.
function startSession(u, b, ip, bad, forbid, nf) {
  ensure();
  b = b || {};
    const cur = activeOf(u.id);
    if (cur) return Object.assign(view(cur, u), { ok: true, existing: true });   // جلسة شغالة بالفعل: نرجعها لا نعمل واحدة أخرى
    const op = String(b.op || '').trim();
    let row = null;
    if (op) {
      row = D.getRow('operations', op);
      if (!row) throw bad('النقلة غير موجودة: ' + op);
      if (String(u.role || '') === 'driver' && String(row.driver || '') !== String(u.party || '')) throw forbid('مشاركة السائق على نقلاته وحدها.');
      if (String(u.role || '') === 'agent' && String(row.agent || '') !== String(u.party || '')) throw forbid('مشاركة الوكيل على نقلاته وحدها.');
    }
    // الجمهور: قاعدة السيرفر — فيه نقلة = أوبريشن + أطراف، من غير نقلة = أوبريشن بس. التضييق مسموح، التوسيع مرفوض.
    const base = op ? 'ops+parties' : 'ops';
    const want = String(b.audience || '').trim();
    let audience = base;
    if (want) {
      if (!['ops', 'ops+parties'].includes(want)) throw bad('الجمهور المسموح: ops أو ops+parties');
      if (want === 'ops') audience = 'ops';
      else if (base === 'ops') throw forbid('لا توسيع للجمهور بدون نقلة — والمشاركة بدون نقلة للأوبريشن فقط.');
      else audience = 'ops+parties';
    }
    const lat = num(b.lat), lng = num(b.lng);
    const code = nextCode(); const at = now();
    const id = Number(db.prepare('INSERT INTO share_sessions(code,user_id,username,role,op,audience,status,started_at,last_ping_at,last_lat,last_lng,last_acc,pings,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, u.id, u.username, u.role, op || null, audience, 'active', at, geoOk(lat, lng) ? at : null,
        geoOk(lat, lng) ? String(lat) : null, geoOk(lat, lng) ? String(lng) : null, geoOk(lat, lng) && b.acc != null ? String(num(b.acc)) : null,
        geoOk(lat, lng) ? 1 : 0, b.test === true ? 1 : 0).lastInsertRowid);
    if (geoOk(lat, lng)) { try { db.prepare('INSERT INTO share_views(share,user_id,at,lat,lng,acc,source) VALUES(?,?,?,?,?,?,?)').run(id, u.id, at, String(lat), String(lng), b.acc != null ? String(num(b.acc)) : null, 'start'); } catch (e) {} }
    const s = byCode(code);
    logAct('share_start', s, u, { ip, after: { status: 'active', audience, op: op || null } });
    try { D.audit(u.username, 'share_start', 'share_sessions', code, { op: op || null, audience }); } catch (e) {}
    return Object.assign(view(s, u), { ok: true });
}
function stopSession(u, b, ip, bad, forbid, nf) {
  ensure();
  b = b || {};
    const s = b.code ? byCode(b.code) : activeOf(u.id);
    if (!s) throw nf('لا مشاركة فعّالة.');
    if (s.user_id !== u.id) throw forbid('إيقاف مشاركتك وحدها.');
    if (s.status === 'stopped') return Object.assign(view(s, u), { ok: true, already: true });
    const why = String(b.reason || '').trim().slice(0, 300) || null;
    db.prepare("UPDATE share_sessions SET status='stopped', stopped_at=?, stop_reason=? WHERE id=?").run(now(), why, s.id);
    const s2 = byCode(s.code);
    logAct('share_stop', s2, u, { ip, after: { status: 'stopped', reason: why } });
    try { D.audit(u.username, 'share_stop', 'share_sessions', s.code, { reason: why }); } catch (e) {}
    return Object.assign(view(s2, u), { ok: true });
}
async function route(o) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = o;
  if (p[0] !== 'share') return false;
  ensure();
  const ip = o.ip || '-';

  // ---------- UI-207: لينك مشاركة عام للقراءة فقط (توكن عشوائي، نقلة واحدة) ----------
  // عام عن قصد: بدون جلسة. التوكن الغلط أو المنتهي أو الملغي = ٤٠٤ (مش ٤٠٣ عشان ما يقولش إن التوكن موجود).
  const SL = require('./sharelink');
  const RESERVED = ['start', 'ping', 'stop', 'mine', 'live', 'manage'];
  if (method === 'GET' && p[1] && !RESERVED.includes(p[1]) && !p[2]) {
    let d = null;
    try { d = SL.resolve(p[1], ip); }
    catch (e) { return send(res, e.status || 400, { error: e.message }), true; }
    if (!d) return send(res, 404, { error: 'الرابط غير صالح أو انتهى' }), true;
    return send(res, 200, d, { 'Cache-Control': 'no-store' }), true;
  }

  if (!u) throw new (o.HttpErr || Error)(401, 'سجّل الدخول الأول.');

  // ---------- بدء مشاركة ----------
  if (method === 'POST' && p[1] === 'start') {
    if (String(u.role || '') === 'portal' || String(u.role || '') === 'applicant') throw forbid('المشاركة الحية لحسابات التشغيل والتطبيقات — العميل بيشارك من مسار نقلته.');
    const b = (await readBody(req, 4096)) || {};
    return send(res, 200, startSession(u, b, ip, bad, forbid, nf)), true;
  }

  // ---------- نبضة موقع ----------
  if (method === 'POST' && p[1] === 'ping') {
    const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = IDM.prior(u.id, 'share/ping', _ik);
    if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // نفس المفتاح = نفس الرد، لا لقطة أخرى
    const b = (await readBody(req, 8192)) || {};
    const s = b.code ? byCode(b.code) : activeOf(u.id);
    if (!s) throw nf('لا مشاركة فعّالة.');
    if (s.user_id !== u.id) throw forbid('النبضة على مشاركتك وحدها.');
    if (s.status !== 'active') throw bad('المشاركة ' + (STATUS[s.status] || s.status) + ' — ابدأ مشاركة جديدة.');
    const lat = num(b.lat), lng = num(b.lng);
    const at = now();
    if (geoOk(lat, lng)) {
      try { db.prepare('INSERT INTO share_views(share,user_id,at,lat,lng,acc,source) VALUES(?,?,?,?,?,?,?)').run(s.id, u.id, at, String(lat), String(lng), b.acc != null ? String(num(b.acc)) : null, 'ping'); } catch (e) {}
      db.prepare('UPDATE share_sessions SET last_ping_at=?, last_lat=?, last_lng=?, last_acc=?, pings=COALESCE(pings,0)+1 WHERE id=?')
        .run(at, String(lat), String(lng), b.acc != null ? String(num(b.acc)) : null, s.id);
    } else {
      db.prepare('UPDATE share_sessions SET last_ping_at=? WHERE id=?').run(at, s.id);   // نبضة من غير موقع: بتثبت إن الجلسة شغالة
    }
    const out = Object.assign(view(byCode(s.code), u), { ok: true });
    IDM.save(u.id, 'share/ping', _ik, out);
    return send(res, 200, out), true;
  }

  if (method === 'POST' && p[1] === 'stop') {
    const b = (await readBody(req, 4096)) || {};
    return send(res, 200, stopSession(u, b, ip, bad, forbid, nf)), true;
  }

  // ---------- المؤشر الثابت ----------
  if (method === 'GET' && p[1] === 'mine') {
    const cur = activeOf(u.id);
    const last = db.prepare('SELECT * FROM share_sessions WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id);
    return send(res, 200, { active: cur ? view(cur, u) : null, last: last ? view(fresh(last), u) : null, stale_after_seconds: STALE_MS / 1000, audience_rule: 'فيه نقلة: أوبريشن + أطراف النقلة · من غير نقلة: أوبريشن بس (التضييق مسموح)' }), true;
  }

  // ---------- من يرى (الأوبريشن أو أطراف النقلة) ----------
  if (method === 'GET' && p[1] === 'live') {
    const rows = db.prepare("SELECT * FROM share_sessions WHERE status='active' ORDER BY last_ping_at DESC LIMIT 200").all().map(fresh).filter(s => s.status === 'active' && canSee(u, s));
    return send(res, 200, { count: rows.length, rows: rows.map(s => Object.assign(view(s, u), { username: s.username, role: s.role, name: (D.db.prepare('SELECT name FROM users WHERE id=?').get(s.user_id) || {}).name || null })) }), true;
  }

  // ---------- UI-207: إدارة لينك المشاركة (موظف، بفعل صريح) ----------
  if (p[1] === 'manage' && !p[2]) {
    const b = method === 'GET' ? {} : ((await readBody(req, 2048)) || {});
    const op = String(b.operation || url.searchParams.get('operation') || '').trim().toUpperCase();
    if (!op) throw bad('رقم النقلة مطلوب');
    const K = require('./compute'); const SC = require('./scope'); const c = K.computeAll();
    const row = c.maps.ops.get(op); if (!row || !SC.see('operations', row, u, c)) throw nf('النقلة غير موجودة');
    if (method === 'GET') return send(res, 200, SL.state(op)), true;
    if (method === 'POST') { try { return send(res, 200, SL.create(op, u, b.days)), true; } catch (e) { throw bad(e.message); } }
    if (method === 'DELETE') return send(res, 200, SL.revoke(op, u)), true;
    throw bad('طريقة غير مدعومة');
  }

  throw bad('مسار مشاركة غير معروف.');
}

module.exports = { route, ensure, activeOf, byCode, canSee, view, startSession, stopSession, STATUS, STALE_MS };
