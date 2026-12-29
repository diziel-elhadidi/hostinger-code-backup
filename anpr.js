'use strict';
// anpr.js — UJ-NEW-31 قارئ لوحات عند البوابة (بريف ١٩ · ٣٠ ديسمبر ٢٠٢٦)
// الكود اللي علينا: استقبال القراءة وتطبيع اللوحة والمطابقة والطابور اليدوي.
// من غير كاميرا البند جاهز ومستني جهاز، والنظام شغال عادي من غيره:
//   أي فشل من الجهاز مايوقفش أي حاجة، الراوت بيرد ٢٠٠ ويتسجل، ومفيش استثناء بيوصل للسيرفر.
//   مفيش ربط تلقائي بنقلة غير مؤكدة، والإدخال اليدوي للبوابة زي ما هو.

const crypto = require('crypto');
const DEFAULTS = { skew_s: 300, dedupe_s: 60, heartbeat_h: 12, review_state: 'محتاج مراجعة', matched_state: 'متطابق' };

const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
const LETTER_FIX = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ى': 'ي', 'ة': 'ه' };

// تطبيع اللوحة: أرقام عربية → لاتينية · شيل المسافات والشرط · توحيد الحروف · حروف كبيرة
function normalizePlate(raw) {
  const s = String(raw == null ? '' : raw);
  let out = '';
  for (const ch of s) {
    if (AR_DIGITS[ch]) { out += AR_DIGITS[ch]; continue; }
    if (LETTER_FIX[ch]) { out += LETTER_FIX[ch]; continue; }
    if (/[\u0600-\u06FF]/.test(ch)) { out += ch; continue; }   // حروف عربية تانية زي ما هي
    if (/[A-Za-z0-9]/.test(ch)) { out += ch.toUpperCase(); continue; }
    // أي مسافة أو شرطة أو رمز بيتشال
  }
  return out;
}

const ensureSql = [
  "CREATE TABLE IF NOT EXISTS anpr_devices (code TEXT PRIMARY KEY, gate TEXT, place TEXT, direction TEXT, secret_ref TEXT, active INTEGER DEFAULT 1, last_seen_at TEXT, disabled_at TEXT, hb_notified_at TEXT)",
  "CREATE TABLE IF NOT EXISTS anpr_events (id INTEGER PRIMARY KEY AUTOINCREMENT, device TEXT, at TEXT, plate_raw TEXT, plate_norm TEXT, truck TEXT, operation TEXT, direction TEXT, matched INTEGER DEFAULT 0, review_state TEXT, note TEXT)"
];
function dbOf(d) {
  const db = d && d.db ? d.db : (() => { try { return require('./db').db; } catch (e) { return null; } })();
  if (!db) throw Object.assign(new Error('قاعدة البيانات مش متاحة'), { status: 500 });
  return db;
}
function ensure(db) { for (const q of ensureSql) db.exec(q); }
function secretOf(code, d) {
  try {
    if (d && typeof d.secret === 'function') return String(d.secret(code) || '');
    const S = require('./secrets');
    if (S && typeof S.get === 'function') return String(S.get('anpr:' + code) || '');
  } catch (e) {}
  return '';
}

// verifyDevice — HMAC-SHA256 بسر الجهاز · رفض فرق وقت > ٥ دقايق · رفض جهاز معطّل
function verifyDevice(code, ts, sig, rawBody, d) {
  const db = dbOf(d); ensure(db);
  const dev = db.prepare('SELECT * FROM anpr_devices WHERE code=?').get(String(code));
  if (!dev) return { ok: false, reason: 'unknown_device' };
  if (dev.disabled_at || !dev.active) return { ok: false, reason: 'disabled' };
  const now = Number((d && d.now_ms) || Date.now());
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now - t) > DEFAULTS.skew_s * 1000) return { ok: false, reason: 'skew' };
  const secret = secretOf(code, d);
  if (!secret) return { ok: false, reason: 'no_secret' };
  const expect = crypto.createHmac('sha256', secret).update(String(rawBody == null ? '' : rawBody)).digest('hex');
  const got = String(sig || '').toLowerCase();
  const okSig = got.length === expect.length && crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(got));
  if (!okSig) return { ok: false, reason: 'bad_sig' };
  try { db.prepare('UPDATE anpr_devices SET last_seen_at=? WHERE code=?').run(new Date(now).toISOString(), String(code)); } catch (e) {}
  return { ok: true, device: dev };
}

// مطابقة اللوحة: رأس العربية أو مقطورتها — باللوحة المطبّعة
let _truckCache = { at: 0, rows: [] };
function matchTruck(plateNorm, d) {
  const db = dbOf(d);
  try {
    const nowMs = Number((d && d.now_ms) || Date.now());
    if (!_truckCache.rows.length || nowMs - _truckCache.at > 60000) {
      _truckCache = { at: nowMs, rows: db.prepare("SELECT code, head_plate, trailer_plate FROM trucks").all() };
    }
    const hit = _truckCache.rows.find((r) => normalizePlate(r.head_plate) === plateNorm || normalizePlate(r.trailer_plate) === plateNorm);
    return hit ? String(hit.code) : null;
  } catch (e) { return null; }
}
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'وصل', 'تحت التسليم'];
function runningTripOf(truck, d) {
  if (!truck) return null;
  const db = dbOf(d);
  try {
    const row = db.prepare('SELECT code FROM operations WHERE truck=? AND status IN (' + ACTIVE.map(() => '?').join(',') + ') ORDER BY id DESC LIMIT 1').get(truck, ...ACTIVE);
    return row ? String(row.code) : null;
  } catch (e) { return null; }
}

// ingest — تطبيع + مطابقة + تسجيل. مفيش تخمين: غير مطابق ⇒ «محتاج مراجعة».
function ingest(payload, d) {
  const db = dbOf(d); ensure(db);
  const p = payload || {};
  const now = (d && d.now) || new Date().toISOString();
  const nowMs = Number((d && d.now_ms) || Date.parse(now) || Date.now());
  const raw = String(p.plate_raw || p.plate || '');
  const norm = normalizePlate(raw);
  const direction = String(p.direction || 'in');
  if (!norm) return { ok: false, reason: 'no_plate' };
  // dedupe: نفس اللوحة ونفس الاتجاه في أقل من ٦٠ ثانية = قراءة واحدة
  try {
    const last = db.prepare('SELECT at FROM anpr_events WHERE device=? AND plate_norm=? AND direction=? ORDER BY id DESC LIMIT 1').get(String(p.device || ''), norm, direction);
    if (last && last.at) {
      const dt = (nowMs - Date.parse(last.at)) / 1000;
      if (Number.isFinite(dt) && dt >= 0 && dt < DEFAULTS.dedupe_s) return { ok: true, deduped: true, plate_norm: norm };
    }
  } catch (e) {}
  const truck = matchTruck(norm, d);
  const operation = truck ? runningTripOf(truck, d) : null;
  const matched = !!(truck && operation);
  const reviewState = matched ? DEFAULTS.matched_state : DEFAULTS.review_state;
  try {
    db.prepare('INSERT INTO anpr_events(device,at,plate_raw,plate_norm,truck,operation,direction,matched,review_state,note) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(String(p.device || ''), now, raw, norm, truck, operation, direction, matched ? 1 : 0, reviewState, p.note || null);
  } catch (e) { return { ok: false, reason: 'write_failed' }; }
  if (matched && d && typeof d.notify === 'function') { try { d.notify({ kind: 'anpr_' + direction, truck, operation, plate: norm }); } catch (e) {} }
  return { ok: true, plate_norm: norm, truck, operation, matched, review_state: reviewState, direction };
}

// review — تأكيد أو رفض بشري مسجّل
function review(id, action, u, d) {
  const db = dbOf(d); ensure(db);
  const act = String(action || '');
  if (!['تأكيد', 'رفض'].includes(act)) throw Object.assign(new Error('إجراء مراجعة غير معروف'), { status: 400 });
  const at = (d && d.now) || new Date().toISOString();
  const who = String((u && (u.username || u.id)) || 'system');
  const row = db.prepare('SELECT id FROM anpr_events WHERE id=?').get(Number(id));
  if (!row) throw Object.assign(new Error('القراءة مش موجودة'), { status: 404 });
  const st = act === 'تأكيد' ? 'مؤكد' : 'مرفوض';
  db.prepare('UPDATE anpr_events SET review_state=?, note=COALESCE(note,\'\')||? WHERE id=?').run(st, ' · ' + st + ' بواسطة ' + who + ' في ' + at, Number(id));
  return { id: Number(id), review_state: st, by: who, at };
}

// heartbeat — جهاز مفيش منه قراءة ١٢ ساعة: إشعار واحد للأوبس
function heartbeat(d) {
  const db = dbOf(d); ensure(db);
  const nowMs = Number((d && d.now_ms) || Date.now());
  const now = (d && d.now) || new Date(nowMs).toISOString();
  let rows = [];
  try { rows = db.prepare('SELECT code,last_seen_at,hb_notified_at FROM anpr_devices WHERE active=1 AND disabled_at IS NULL').all(); } catch (e) { return []; }
  const out = [];
  for (const r of rows) {
    const last = r.last_seen_at ? Date.parse(r.last_seen_at) : null;
    const stale = last == null || (nowMs - last) > DEFAULTS.heartbeat_h * 3600 * 1000;
    if (!stale) continue;
    if (r.hb_notified_at) continue;   // إشعار واحد بس
    try { db.prepare('UPDATE anpr_devices SET hb_notified_at=? WHERE code=?').run(now, r.code); } catch (e) {}
    if (d && typeof d.notify === 'function') { try { d.notify({ kind: 'anpr_heartbeat', device: r.code, last_seen_at: r.last_seen_at }); } catch (e) {} }
    out.push({ device: r.code, last_seen_at: r.last_seen_at });
  }
  return out;
}

// راوت الجهاز: أي فشل بيرد ٢٠٠ ويتسجل — مفيش استثناء بيوصل للسيرفر
async function route({ res, p, method, send, readBody, req }) {
  if (!p || p[0] !== 'anpr') return false;
  if (method === 'POST' && p[1] === 'read' && !p[2]) {
    let body = {};
    try { body = (readBody ? await readBody(req) : {}) || {}; } catch (e) { body = {}; }
    let out = { ok: false };
    try {
      const v = verifyDevice(String(body.device || ''), body.ts, body.sig, body.raw == null ? JSON.stringify(body.payload || {}) : body.raw, {});
      if (!v.ok) { send(res, 200, { ok: false, reason: v.reason }); return true; }
      out = ingest({ device: body.device, plate_raw: (body.payload || {}).plate_raw, direction: (body.payload || {}).direction }, {});
    } catch (e) { out = { ok: false, reason: 'error' }; }
    send(res, 200, out);
    return true;
  }
  return false;
}

module.exports = { DEFAULTS, normalizePlate, verifyDevice, ingest, review, heartbeat, matchTruck, runningTripOf, route, ensure };
