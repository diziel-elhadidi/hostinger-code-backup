'use strict';
// دردشة الرحلة (قرار محمد 2026-12-08): محادثة واحدة لكل رحلة بين السواق والعميل وموظف الأوبريشن.
//   GET  /api/chat/trips            رحلات المستخدم اللي ليه فيها محادثة + آخر رسالة + عدد غير المقروء
//   GET  /api/chat/unread           عدّاد للشاشة (رقم واحد)
//   GET  /api/chat/<op>?since=<id>  الرسائل (سواق/عميل/أوبريشن بس)
//   POST /api/chat/<op>             إرسال رسالة { body }
//   POST /api/chat/<op>/read        تعليم كمقروء { last }
//   GET  /api/chat/<op>/evidence    نسخة كاملة للمحادثة كدليل (الأوبريشن بس) — لشاشة النزاعات
//
// قواعد ثابتة:
//   • الرسائل محفوظة مع الرحلة للأبد: مفيش تعديل ولا حذف — trigger في قاعدة البيانات بيرفض UPDATE/DELETE.
//   • ممنوع تبادل أرقام تليفونات ولا روابط خارجية: بتتحجب قبل الحفظ (بتتحفظ محجوبة) وبتتعلّم في الرد.
//   • الأطراف: سواق الرحلة + عميل الشحنة + موظفي الأوبريشن. الأدمن مش طرف إلا بمنحة صريحة في trip_chat_grants.
//   • مفيش صور ولا مرفقات في النسخة دي (المرحلة الثانية).
const D = require('./db'); const K = require('./compute'); const AP = require('./approve'); const PT = require('./portal'); const NT = require('./notify');
const EX = require('./extras');
const fs = require('node:fs'); const path = require('node:path'); const { spawnSync } = require('node:child_process');

const MAX_LEN = 1000;
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const LABEL = { driver: 'السائق', client: 'العميل', ops: 'الأوبريشن', sales: 'المبيعات', agent: 'الوكيل' };
function notifyChat(ids, op, n) {   // قرار Main 2026-12-10: السواق بياخد راوت تطبيقه مش /chat.html
  return NT.safe(() => { const drv = [], rest = [];
    for (const id of ids) { let r2 = null; try { r2 = D.db.prepare('SELECT role FROM users WHERE id=?').get(id); } catch (e) {}
      if (r2 && r2.role === 'driver') drv.push(id); else rest.push(id); }
    const restUrl = (n && n.url) ? n.url : '/chat.html?op=' + encodeURIComponent(op); let sent = 0;
    if (drv.length) sent += NT.notify(drv, Object.assign({}, n, { url: '/driver/' }));
    if (rest.length) sent += NT.notify(rest, Object.assign({}, n, { url: restUrl }));
    return sent; });
}
// أزرار الرد السريع (قرار Main 2026-12-08): نص بس — مش بتغيّر حالة الرحلة ولا بتسجل استلام. التسليم بإيد الأوبريشن.
const QUICK = { driver: ['وصلت', 'مستني', 'تأخير'], client: ['استلمت الشحنة', 'فيه مشكلة'] };

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    username TEXT NOT NULL,
    role TEXT NOT NULL,
    body TEXT NOT NULL,
    redacted INTEGER NOT NULL DEFAULT 0,
    quick INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL)`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_chat_op ON trip_chat(op, id)').run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_read (op TEXT NOT NULL, user_id INTEGER NOT NULL, last_id INTEGER NOT NULL DEFAULT 0, at TEXT, PRIMARY KEY(op, user_id))`).run();
  // مقروء لكل رسالة ولكل طرف (مين قرأ وإمتى) — مش جزء من الدليل، فمسموح يتشال لما الطرف يعلّم المحادثة غير مقروء
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_seen (chat_id INTEGER NOT NULL, op TEXT NOT NULL, user_id INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(chat_id, user_id))`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_chat_seen_op ON trip_chat_seen(op, user_id)').run();
  // جروبات المحادثة على النقلة
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, name TEXT NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, closed_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_group_members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY(group_id, user_id))`).run();
  if (!D.db.prepare('PRAGMA table_info(trip_chat)').all().some((c) => c.name === 'group_id')) D.db.exec('ALTER TABLE trip_chat ADD COLUMN group_id INTEGER NOT NULL DEFAULT 0');
  if (!D.db.prepare('PRAGMA table_info(trip_chat_groups)').all().some((c) => c.name === 'kind')) D.db.exec("ALTER TABLE trip_chat_groups ADD COLUMN kind TEXT NOT NULL DEFAULT 'custom'");
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_grants (op TEXT NOT NULL, user_id INTEGER NOT NULL, by_user TEXT, at TEXT, PRIMARY KEY(op, user_id))`).run();
  // صور المحادثة: الأصل محفوظ + نسخة مضغوطة للعرض. مفيش تعديل ولا حذف زي الرسائل
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_files (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, op TEXT NOT NULL, stored TEXT NOT NULL, thumb TEXT, mime TEXT, size INTEGER, created_at TEXT NOT NULL)`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_chat_files_chat ON trip_chat_files(chat_id)').run();
  try { D.db.prepare(`CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_update BEFORE UPDATE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END`).run(); } catch (e) {}
  try { D.db.prepare(`CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_delete BEFORE DELETE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END`).run(); } catch (e) {}
  if (!D.db.prepare('PRAGMA table_info(trip_chat)').all().some((c) => c.name === 'kind')) D.db.exec("ALTER TABLE trip_chat ADD COLUMN kind TEXT NOT NULL DEFAULT 'msg'");
  // الدليل: الرسائل مش بتتعدل ولا بتتمسح — القاعدة نفسها بترفض
  D.db.prepare(`CREATE TRIGGER IF NOT EXISTS tr_trip_chat_no_update BEFORE UPDATE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END`).run();
  D.db.prepare(`CREATE TRIGGER IF NOT EXISTS tr_trip_chat_no_delete BEFORE DELETE ON trip_chat BEGIN SELECT RAISE(ABORT, 'trip chat is immutable'); END`).run();
  _ready = true;
}
try { setImmediate(() => { try { ensure(); } catch (e) {} }); } catch (e) {}

// ---- حجب الأرقام والروابط ----
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩', EN_DIGITS = '0123456789';
const toEn = (s) => String(s).replace(/[٠-٩]/g, (ch) => EN_DIGITS[AR_DIGITS.indexOf(ch)]);
const countDigits = (s) => (toEn(s).match(/\d/g) || []).length;
const URL_RE = /((?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|net|org|io|eg|app|me|link|xyz|info|co|shop|store)\b(?:\/\S*)?)/gi;
const PHONE_RE = /(\+?[\d٠-٩][\d٠-٩\s\-().]{5,}[\d٠-٩])/g;
function scrub(raw) {
  let s = String(raw || '');
  let hit = false;
  s = s.replace(URL_RE, () => { hit = true; return '[رابط محجوب]'; });
  s = s.replace(PHONE_RE, (m) => { if (countDigits(m) >= 8) { hit = true; return '[رقم محجوب]'; } return m; });
  return { body: s.trim(), redacted: hit };
}

// ---- مين المستخدم في المحادثة ----
function driverCodeOf(u) {
  if (!u) return '';
  if (u.role === 'driver') return String(u.party || '');
  try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; } catch (e) { return ''; }
}
function whoami(u) {
  if (!u) return null;
  const dc = driverCodeOf(u);
  if (dc) return { role: 'driver', code: dc, id: u.id, username: u.username };
  if (u.role === PT.ROLE) {
    let p = null; try { p = D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(u.party || '')); } catch (e) { p = null; }
    if (!p) return null;
    let kind = 'client'; try { kind = PT.kindOf(p); } catch (e) { kind = 'client'; }
    return { role: kind === 'client' ? 'client' : kind, code: String(p.code), id: u.id, username: u.username };
  }
  if (u.role === 'operations') return { role: 'ops', code: '', id: u.id, username: u.username };
  return { role: 'staff', code: '', id: u.id, username: u.username };   // أدمن/غيره: مش طرف إلا بمنحة
}
function granted(op, uid) { try { return !!D.db.prepare('SELECT 1 FROM trip_chat_grants WHERE op=? AND user_id=?').get(String(op), uid); } catch (e) { return false; } }

// ---- الصلاحية على رحلة معيّنة ----
function access(u, code, c) {
  ensure();
  const who = whoami(u); if (!who) return null;
  const cc = c || K.computeAll();
  const o = cc.maps.ops.get(String(code || '')); if (!o) return null;
  if (who.role === 'driver' && o.driver === who.code) return { who, o, label: LABEL.driver };
  if (who.role === 'client' && o.client === who.code && AP.isApproved(o)) return { who, o, label: LABEL.client };
  if (who.role === 'ops') {   // 2026-12-08: الأوبريشن على النقلات المكلّف عليها بس (التكليف على الشاحنة)
    const emp = String(u.employee || '');
    const lead = !!(u.lead || u.role_full === 'ops_mgr');
    let tOps = ''; try { const t = D.db.prepare('SELECT ops_emp FROM trucks WHERE code=?').get(String(o.truck || '')); tOps = t && t.ops_emp ? String(t.ops_emp) : ''; } catch (e) {}
    const creator = String(o.created_by || '') === String(u.username || '');
    if (lead || creator || !tOps || (emp && tOps === emp)) return { who, o, label: LABEL.ops };
    return null;   // مش مكلّف على النقلة دي
  }
  if (granted(o.code, u.id)) return { who, o, label: who.role === 'ops' ? LABEL.ops : LABEL.ops };
  return null;
}

// ---- أسماء آمنة للأطراف (بدون أرقام ولا أسماء شخصية) ----
function partyLabels(o) {
  const out = [];
  let d = null; try { d = K.computeAll().maps.drv.get(o.driver); } catch (e) { d = null; }
  const dh = d && (d.display_handle || d.driver_code) ? (d.display_handle || d.driver_code) : String(o.driver || '');
  out.push({ role: 'driver', label: LABEL.driver + (dh ? ' · ' + dh : '') });
  out.push({ role: 'client', label: LABEL.client });
  out.push({ role: 'ops', label: LABEL.ops });
  return out;
}
function participants(o) {   // 2026-12-08: أطراف النقلة بس — مش كل الأقسام وكل الموردين
  const ids = [];
  const dcode = String(o.driver || '');
  if (dcode) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role='driver' AND party=?").all(dcode)) ids.push({ id: r.id, role: 'driver' });
  const ccode = String(o.client || '');   // chat-client-approved-only: عميل المنصة بيظهر في الدردشة بس لو طلبه بقى نقلة معتمدة
  if (ccode && AP.isApproved(o)) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role='portal' AND party=?").all(ccode)) ids.push({ id: r.id, role: 'client' });
  let tOps = ''; try { const t = D.db.prepare('SELECT ops_emp FROM trucks WHERE code=?').get(String(o.truck || '')); tOps = t && t.ops_emp ? String(t.ops_emp) : ''; } catch (e) {}
  // 2026-12-08 (قرار محمد): لو الشاحنة مش متكلف عليها حد، كل موظفي الأوبريشن النشطين أطراف — نفس منطق access()
  if (tOps) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('operations','ops_mgr') AND employee=?").all(tOps)) ids.push({ id: r.id, role: 'ops' });
  else for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('operations','ops_mgr')").all()) ids.push({ id: r.id, role: 'ops' });
  let sEmp = ''; try { const cp = D.db.prepare('SELECT sales_emp FROM parties WHERE code=?').get(String(o.client || '')); sEmp = cp && cp.sales_emp ? String(cp.sales_emp) : ''; } catch (e) {}
  // نفس المنطق للمبيعات: لو العميل مش عليه مندوب، كل مندوبي المبيعات النشطين أطراف
  if (sEmp) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('sales','sales_mgr') AND employee=?").all(sEmp)) ids.push({ id: r.id, role: 'sales' });
  else if (String(o.client || '')) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('sales','sales_mgr')").all()) ids.push({ id: r.id, role: 'sales' });
  const sup = String(o.supplier || '');
  if (sup) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('agent','supplier') AND party=?").all(sup)) ids.push({ id: r.id, role: 'agent' });
  for (const r of D.db.prepare('SELECT user_id FROM trip_chat_grants WHERE op=?').all(String(o.code))) ids.push({ id: r.user_id, role: 'ops' });
  return ids;
}

// ===== OCR: حجب أرقام/روابط جوّه الصور =====
const TESS_CAND = [process.env.DIZIEL_TESS, (process.env.HOME || '') + '/bin/tesseract', '/home/u203575446/bin/tesseract', '/usr/bin/tesseract'].filter(Boolean);
const TESS_BIN = TESS_CAND.find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } }) || '';
const TD_CAND = [process.env.DIZIEL_TESSDATA, (process.env.HOME || '') + '/tessdata', '/home/u203575446/tessdata', '/usr/share/tesseract-ocr/5/tessdata', '/usr/share/tessdata'].filter(Boolean);
const TESS_DATA = TD_CAND.find((p) => { try { return fs.existsSync(p + '/ara.traineddata'); } catch (e) { return false; } }) || '';
const IMG_SENSITIVE = /(?:\+?\d[\d\s\-]{7,}\d)|(?:https?:\/\/)|(?:www\.)|(?:wa\.me)|(?:t\.me)|(?:\.com\b)|(?:\.net\b)|(?:\.eg\b)/i;
function ocrScan(abs) {
  try {
    if (!TESS_BIN || !TESS_DATA) return { ok: false, why: 'no-binary' };
    const base = '/tmp/dzocr-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
    const r = spawnSync(TESS_BIN, [abs, base, '-l', 'ara+eng', 'tsv'], { timeout: 30000, env: Object.assign({}, process.env, { TESSDATA_PREFIX: TESS_DATA }) });
    if (!r || r.status !== 0) return { ok: false, why: 'run-failed' };
    let tsv = ''; try { tsv = fs.readFileSync(base + '.tsv', 'utf8'); } catch (e) { return { ok: false, why: 'no-tsv' }; }
    try { fs.unlinkSync(base + '.tsv'); } catch (e) {}
    const boxes = [];
    const lines = tsv.split('\n');
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split('\t');
      if (c.length < 12) continue;
      const txt = String(c[11] || '').trim();
      if (!txt || !IMG_SENSITIVE.test(txt)) continue;
      const x = +c[6], y = +c[7], w = +c[8], h = +c[9];
      if (!(w > 0 && h > 0)) continue;
      boxes.push([Math.max(0, x - 4), Math.max(0, y - 4), x + w + 4, y + h + 4]);
    }
    return { ok: true, hits: boxes.length, boxes };
  } catch (e) { return { ok: false, why: 'exception' }; }
}
function ocrBlur(abs, boxes) {
  if (!boxes || !boxes.length) return false;
  const draw = boxes.map((b) => 'rectangle ' + b.join(',')).join(' ');
  const r = spawnSync('/usr/bin/gm', ['convert', abs, '-fill', '#111111', '-draw', draw, abs], { timeout: 25000 });
  return !!(r && r.status === 0);
}

function imgOf(ids) {
  const out = {};
  if (!ids.length) return out;
  const q = D.db.prepare(`SELECT * FROM trip_chat_files WHERE chat_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  for (const f of q) out[f.chat_id] = { id: f.id, url: '/api/chat/file/' + f.id, orig_url: '/api/chat/file/' + f.id + '?orig=1', mime: f.mime || '', size: f.size || 0, dur: f.dur || null };
  return out;
}
function msgs(code, since, o) {
  ensure();
  const rows = since
    ? D.db.prepare('SELECT * FROM trip_chat WHERE op=? AND group_id=0 AND id>? ORDER BY id').all(String(code), +since || 0)
    : D.db.prepare('SELECT * FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id').all(String(code));
  const imgs = imgOf(rows.filter((r) => r.kind === 'img' || r.kind === 'audio').map((r) => r.id));
  const seen = o ? seenOf(code, o) : {};
  return rows.map((r) => ({ id: r.id, role: r.role, who: r.role === 'driver' ? LABEL.driver : r.role === 'client' ? LABEL.client : LABEL.ops, body: r.body, at: r.created_at, quick: !!r.quick, redacted: !!r.redacted, kind: r.kind || 'msg', img: r.kind === 'img' ? (imgs[r.id] || null) : null, audio: r.kind === 'audio' ? (imgs[r.id] || null) : null, loc: (r.kind === 'loc' && r.lat != null) ? { lat: r.lat, lng: r.lng, label: r.label || '' } : null, readers: seen[r.id] || [] }));
}
function unreadOf(code, uid) {
  ensure();
  const r = D.db.prepare('SELECT last_id FROM trip_chat_read WHERE op=? AND user_id=?').get(String(code), uid);
  const last = r ? +r.last_id : 0;
  const m = D.db.prepare('SELECT COUNT(*) n, COALESCE(MAX(id),0) mx FROM trip_chat WHERE op=? AND group_id=0 AND id>?').get(String(code), last);
  return { unread: m ? m.n : 0, last_id: m ? m.mx : 0, seen: last };
}
function markRead(code, uid, last) {
  ensure();
  const m = D.db.prepare('SELECT COALESCE(MAX(id),0) mx FROM trip_chat WHERE op=? AND group_id=0').get(String(code));
  const v = Math.min(+last || 0, m ? m.mx : 0);
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MAX(last_id,excluded.last_id), at=excluded.at').run(String(code), uid, v, D.now());
  try { D.db.prepare('INSERT INTO trip_chat_seen(chat_id,op,user_id,at) SELECT id,op,?,? FROM trip_chat WHERE op=? AND group_id=0 AND id<=? AND user_id<>? ON CONFLICT(chat_id,user_id) DO NOTHING').run(uid, D.now(), String(code), v, uid); } catch (e) {}
  return v;
}
// تعليم المحادثة غير مقروءة من رسالة معينة (last) — بيمسح علامات المقروء من الرسالة دي وطالع
function markUnread(code, uid, from) {
  ensure();
  const m = D.db.prepare('SELECT COALESCE(MIN(id),0) mn, COALESCE(MAX(id),0) mx FROM trip_chat WHERE op=? AND group_id=0').get(String(code));
  const start = Math.max(+from || 0, m ? m.mn : 0);
  let n = 0;
  try { n = D.db.prepare('DELETE FROM trip_chat_seen WHERE op=? AND user_id=? AND chat_id>=?').run(String(code), uid, start).changes; } catch (e) { n = 0; }
  const keep = Math.max(0, start - 1);
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MIN(last_id,excluded.last_id), at=excluded.at').run(String(code), uid, keep, D.now());
  return { from: start, cleared: n };
}
function seenOf(code, o) {
  const out = {};
  try {
    const role = {};
    for (const p of participants(o)) role[p.id] = p.role;
    const rows = D.db.prepare('SELECT chat_id,user_id,at FROM trip_chat_seen WHERE op=?').all(String(code));
    for (const r of rows) {
      const rr = role[r.user_id] || 'ops';
      (out[r.chat_id] = out[r.chat_id] || []).push({ role: rr, label: LABEL[rr] || rr, at: r.at });
    }
  } catch (e) {}
  return out;
}
// ===== جروبات المحادثة على النقلة =====
function grp(gid) { try { return D.db.prepare('SELECT * FROM trip_chat_groups WHERE id=?').get(+gid) || null; } catch (e) { return null; } }
function grpMembers(gid) { try { return D.db.prepare('SELECT user_id, role FROM trip_chat_group_members WHERE group_id=?').all(+gid); } catch (e) { return []; } }
function grpMemberRole(gid, uid) { try { const m = D.db.prepare('SELECT role FROM trip_chat_group_members WHERE group_id=? AND user_id=?').get(+gid, uid); return m ? m.role : ''; } catch (e) { return ''; } }
function grpOpen(g) {
  if (!g) return false;
  if (g.closed_at) return false;
  try {
    const s = String(g.op || '');
    if (s.indexOf('TRIP:') === 0) {
      const r = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.slice(5));
      return !!(r && ACTIVE.indexOf(String(r.status)) >= 0);
    }
    if (s.indexOf('PROJ:') === 0) {
      const q = D.db.prepare('SELECT COUNT(*) n FROM operations o JOIN offers f ON f.code=o.offer WHERE f.project=? AND o.status IN (' + ACTIVE.map(() => '?').join(',') + ')').get(s.slice(5), ...ACTIVE);
      return !!(q && q.n > 0);
    }
    const r2 = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s);
    return !!(r2 && ACTIVE.indexOf(String(r2.status)) >= 0);
  } catch (e) { return true; }
}
function gkey(g) { return String(g.op) + '#g' + g.id; }
function gSeen(g) {
  const out = {};
  try {
    const role = {};
    for (const m of grpMembers(g.id)) role[m.user_id] = m.role;
    for (const r of D.db.prepare('SELECT chat_id,user_id,at FROM trip_chat_seen WHERE op=?').all(gkey(g))) {
      const rr = role[r.user_id] || 'ops';
      (out[r.chat_id] = out[r.chat_id] || []).push({ role: rr, label: LABEL[rr] || rr, at: r.at });
    }
  } catch (e) {}
  return out;
}
function gMsgs(g, since) {
  ensure();
  const rows = since
    ? D.db.prepare('SELECT * FROM trip_chat WHERE group_id=? AND id>? ORDER BY id').all(g.id, +since || 0)
    : D.db.prepare('SELECT * FROM trip_chat WHERE group_id=? ORDER BY id').all(g.id);
  const imgs = imgOf(rows.filter((r) => r.kind === 'img' || r.kind === 'audio').map((r) => r.id));
  const seen = gSeen(g);
  return rows.map((r) => ({ id: r.id, role: r.role, who: LABEL[r.role] || r.role, body: r.body, at: r.created_at, quick: !!r.quick, redacted: !!r.redacted, kind: r.kind || 'msg', img: r.kind === 'img' ? (imgs[r.id] || null) : null, audio: r.kind === 'audio' ? (imgs[r.id] || null) : null, loc: (r.kind === 'loc' && r.lat != null) ? { lat: r.lat, lng: r.lng, label: r.label || '' } : null, readers: seen[r.id] || [] }));
}
function gMarkRead(g, uid, last) {
  const m = D.db.prepare('SELECT COALESCE(MAX(id),0) mx FROM trip_chat WHERE group_id=?').get(g.id);
  const v = Math.min(+last || 0, m ? m.mx : 0);
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MAX(last_id,excluded.last_id), at=excluded.at').run(gkey(g), uid, v, D.now());
  try { D.db.prepare('INSERT INTO trip_chat_seen(chat_id,op,user_id,at) SELECT id,?,?,? FROM trip_chat WHERE group_id=? AND id<=? AND user_id<>? ON CONFLICT(chat_id,user_id) DO NOTHING').run(gkey(g), uid, D.now(), g.id, v, uid); } catch (e) {}
  return v;
}
function gUnread(g, uid, from) {
  const m = D.db.prepare('SELECT COALESCE(MIN(id),0) mn FROM trip_chat WHERE group_id=?').get(g.id);
  const start = Math.max(+from || 0, m ? m.mn : 0);
  let n = 0;
  try { n = D.db.prepare('DELETE FROM trip_chat_seen WHERE op=? AND user_id=? AND chat_id>=?').run(gkey(g), uid, start).changes; } catch (e) { n = 0; }
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MIN(last_id,excluded.last_id), at=excluded.at').run(gkey(g), uid, Math.max(0, start - 1), D.now());
  return { from: start, cleared: n };
}
// القنوات الثابتة في كل رحلة: قناة الرحلة + قناة العميل والوكيل (من غير السواق)
const CHANNELS = [
  { kind: 'trip', name: 'قناة الرحلة', roles: ['driver', 'client', 'ops', 'sales'] },
  { kind: 'agent', name: 'قناة العميل والوكيل', roles: ['client', 'agent', 'ops', 'sales'] }
];
function projectOf(o) {
  try {
    const r = D.db.prepare('SELECT f.project FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(String(o.code));
    return r && r.project ? String(r.project) : '';
  } catch (e) { return ''; }
}
function scopeOf(o) { const p = projectOf(o); return p ? ('PROJ:' + p) : ('TRIP:' + String(o.code)); }
function agentPartyOf(o) {
  try {
    const r = D.db.prepare('SELECT agent FROM parties WHERE code=?').get(String(o.client || ''));
    return r && r.agent ? String(r.agent) : '';
  } catch (e) { return ''; }
}
function ensureChannels(o) {
  ensure();
  const all = participants(o);
  const ap = agentPartyOf(o);
  const agentUsers = ap ? D.db.prepare("SELECT id FROM users WHERE active=1 AND party=? AND role IN ('portal','agent','supplier')").all(ap).map((r) => ({ id: r.id, role: 'agent' })) : [];
  const scope = scopeOf(o);
  for (const ch of CHANNELS) {
    const chScope = ch.kind === 'agent' ? scope : String(o.code);
    let g = null;
    try { g = D.db.prepare('SELECT * FROM trip_chat_groups WHERE op=? AND kind=?').get(chScope, ch.kind); } catch (e) { g = null; }
    if (!g) {
      try {
        const ins = D.db.prepare('INSERT INTO trip_chat_groups(op,name,created_by,created_at,kind) VALUES(?,?,?,?,?)').run(chScope, ch.name, 0, D.now(), ch.kind);
        g = D.db.prepare('SELECT * FROM trip_chat_groups WHERE id=?').get(Number(ins.lastInsertRowid));
      } catch (e) { continue; }
    }
    const want = all.filter((x) => ch.roles.indexOf(x.role) >= 0).concat(ch.kind === 'agent' ? agentUsers : []);
    const st = D.db.prepare('INSERT INTO trip_chat_group_members(group_id,user_id,role,added_at) VALUES(?,?,?,?) ON CONFLICT(group_id,user_id) DO NOTHING');
    for (const m of want) { try { st.run(g.id, m.id, m.role, D.now()); } catch (e) {} }
  }
}
function gList(o, uid) {
  ensure();
  let gs = [];
  try {
    const keys = [String(o.code), scopeOf(o)];
    gs = D.db.prepare(`SELECT * FROM trip_chat_groups WHERE op IN (${keys.map(() => '?').join(',')}) ORDER BY id`).all(...keys);
  } catch (e) { gs = []; }
  return gs.map((g) => {
    const mem = grpMembers(g.id);
    const last = D.db.prepare('SELECT id,role,body,kind,created_at FROM trip_chat WHERE op=? AND group_id=? ORDER BY id DESC LIMIT 1').get(String(o.code), g.id);
    const rd = D.db.prepare('SELECT last_id FROM trip_chat_read WHERE op=? AND user_id=?').get(gkey(g), uid);
    const un = D.db.prepare('SELECT COUNT(*) n FROM trip_chat WHERE op=? AND group_id=? AND id>? AND user_id<>?').get(String(o.code), g.id, rd ? +rd.last_id : 0, uid).n;
    return { id: g.id, name: g.name, open: grpOpen(g), members: Array.from(new Set(mem.map((m) => m.role))).map((r) => ({ role: r, label: LABEL[r] || r })), last: last ? { body: last.kind === 'img' ? '📷 صورة' : last.body, at: last.created_at, role: last.role } : null, unread: un, mine: grpMemberRole(g.id, uid) !== '' };
  });
}

function opCard(o) {
  return { code: o.code, status: o.status, start_date: o.start_date || null, from_place: o.from_place || '', to_place: o.to_place || '', cargo: o.cargo || '', tons: o.tons ?? null, plate: o.plate || '' };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody } = ctx;
  // ممكن تتنادى من نقطة توجيه مبسّطة (notify) — فنكمّل الأدوات الناقصة هنا بدل ما نفترض وجودها
  // الأخطاء لازم تكون من نفس نوع HttpErr بتاع السيرفر (server.js بيعمل instanceof)، فاللي مش موجود في ctx بنبنيه من bad بتاعه
  const mk = (code, m) => { try { if (typeof ctx.bad === 'function') { const e = ctx.bad(m); e.status = code; return e; } } catch (e) {} const e2 = new Error(m); e2.status = code; return e2; };
  const forbid = ctx.forbid || ((m) => mk(403, m || 'ممنوع'));
  const bad = ctx.bad || ((m) => mk(400, m || 'طلب غير صالح'));
  const nf = ctx.nf || ((m) => mk(404, m || 'غير موجود'));
  let url = ctx.url;
  if (!url) { try { url = new URL(String(req && req.url || '/'), 'http://local'); } catch (e) { url = { searchParams: new URLSearchParams('') }; } }
  if (!p || p[0] !== 'chat') return false;
  ensure();
  const who = whoami(u);
  if (!who) throw forbid('الدردشة لأطراف الرحلة بس');

  // GET /api/chat/trips
  if (p[1] === 'trips' && !p[2] && method === 'GET') {
    const c = K.computeAll();
    let list;
    if (who.role === 'ops' || who.role === 'staff') {
      const has = new Set(D.db.prepare('SELECT DISTINCT op FROM trip_chat').all().map((r) => r.op));
      list = c.R.operations.filter((o) => ACTIVE.includes(o.status) || has.has(o.code));
      if (who.role === 'staff') list = list.filter((o) => granted(o.code, u.id));
      list = list.filter((o) => AP.isApproved(o));
      if (who.role === 'ops') list = list.filter((o) => !!access(u, o.code, c));   // chat-ops-own-trips: الأوبريشن يشوف نقلاته بس (نفس منطق access) — كان بيسرد كل النقلات ويقصّها على 80
    } else if (who.role === 'driver') {
      list = c.R.operations.filter((o) => o.driver === who.code && AP.isApproved(o));
    } else if (who.role === 'client') {
      list = c.R.operations.filter((o) => o.client === who.code && AP.isApproved(o));
    } else list = [];
    const _per = Math.min(200, Math.max(1, parseInt(url.searchParams.get('per') || '80', 10) || 80));
    const _page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const _total = list.length, _pages = Math.max(1, Math.ceil(_total / _per));
    list = list.slice((_page - 1) * _per, _page * _per);   // chat-trips-paging: باجينيشن بدل قص على 80
    const out = list.map((o) => {
      const last = D.db.prepare('SELECT id,role,body,kind,created_at FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id DESC LIMIT 1').get(o.code);
      const ur = unreadOf(o.code, u.id);
      return Object.assign(opCard(o), { last: last ? { body: last.kind === 'img' ? '📷 صورة' : last.body, at: last.created_at, role: last.role } : null, unread: ur.unread, msgs: D.db.prepare('SELECT COUNT(*) n FROM trip_chat WHERE op=? AND group_id=0').get(o.code).n });
    }).sort((a, b) => String((b.last && b.last.at) || '').localeCompare(String((a.last && a.last.at) || '')) || String(b.start_date || '').localeCompare(String(a.start_date || '')));
    return send(res, 200, { me: { role: who.role, label: LABEL[who.role] || '' }, trips: out, total: _total, page: _page, pages: _pages, per: _per }), true;
  }

  // GET /api/chat/unread
  if (p[1] === 'unread' && method === 'GET') {
    let n = 0;
    try {
      const r = D.db.prepare(`SELECT COUNT(*) n FROM trip_chat m LEFT JOIN trip_chat_read r ON r.op=m.op AND r.user_id=? WHERE m.id > COALESCE(r.last_id,0) AND m.user_id<>?`).get(u.id, u.id);
      n = r ? r.n : 0;
    } catch (e) { n = 0; }
    return send(res, 200, { unread: n }), true;
  }

  // GET /api/chat/file/<id> — صورة من المحادثة (الأطراف بس) أو الأصل بـ ?orig=1
  if (p[1] === 'file' && p[2] && method === 'GET') {
    const f = D.db.prepare('SELECT * FROM trip_chat_files WHERE id=?').get(+p[2]);
    if (!f) throw nf('الصورة غير موجودة');
    if (!access(u, f.op)) throw forbid('مالكش صلاحية على الصورة دي');
    const orig = url.searchParams.get('orig') === '1';
    const file = orig || !f.thumb ? f.stored : f.thumb;
    const nm = orig ? ('photo' + (path.extname(f.stored) || '.jpg')) : 'photo.jpg';
    return EX.sendStored(res, url, file, nm, nf), true;
  }

  // /api/chat/<op>...
  const code = String(p[1] || '').trim();
  if (!code) throw nf('الرحلة غير محددة');
  const ax = access(u, code);
  if (!ax) { try { D.audit(u.username, 'chat_denied', 'operations', code, { path: String(url && url.pathname || '') }); } catch (e) {} throw forbid('مالكش صلاحية على محادثة الرحلة دي'); }
  const o = ax.o;

  // GET /api/chat/<op>/evidence  (الأوبريشن بس — دليل النزاعات)
  if (p[2] === 'evidence' && method === 'GET') {
    if (who.role !== 'ops' && who.role !== 'staff') throw forbid('نسخة الدليل للأوبريشن بس');
    const rows = D.db.prepare('SELECT * FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id').all(o.code);
    const imgs = imgOf(rows.filter((r) => r.kind === 'img' || r.kind === 'audio').map((r) => r.id));
    const seen = seenOf(o.code, o);
    let chans = [];
    try {
      ensureChannels(o);
      const keys = [String(o.code), scopeOf(o)];
      chans = D.db.prepare(`SELECT * FROM trip_chat_groups WHERE op IN (${keys.map(() => '?').join(',')}) ORDER BY id`).all(...keys).map((g) => ({ id: g.id, name: g.name, kind: g.kind, scope: g.op, members: grpMembers(g.id).map((m) => LABEL[m.role] || m.role), messages: gMsgs(g, 0) }));
    } catch (e) { chans = []; }
    return send(res, 200, { op: opCard(o), parties: partyLabels(o), count: rows.length, channels: chans, messages: rows.map((r) => ({ id: r.id, role: r.role, username: r.username, body: r.body, at: r.created_at, quick: !!r.quick, redacted: !!r.redacted, kind: r.kind || 'msg', img: r.kind === 'img' ? (imgs[r.id] || null) : null, audio: r.kind === 'audio' ? (imgs[r.id] || null) : null, loc: (r.kind === 'loc' && r.lat != null) ? { lat: r.lat, lng: r.lng, label: r.label || '' } : null, readers: seen[r.id] || [] })) }), true;
  }

  // POST /api/chat/<op>/read
  if (p[2] === 'read' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { b = {}; }
    const v = markRead(o.code, u.id, b.last);
    return send(res, 200, { ok: true, last: v }), true;
  }

  // POST /api/chat/<op>/unread  { last } — علّم المحادثة غير مقروءة من الرسالة دي وطالع (أو من الأول)
  if (p[2] === 'unread' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { b = {}; }
    const r = markUnread(o.code, u.id, b.last);
    try { D.audit(u.username, 'chat_unread', 'operations', o.code, r); } catch (e) {}
    return send(res, 200, Object.assign({ ok: true }, r)), true;
  }

  // ===== جروبات المحادثة على النقلة =====
  if (p[2] === 'groups' && method === 'GET') {
    try { ensureChannels(o); } catch (e) {}
    return send(res, 200, { op: opCard(o), groups: gList(o, u.id), can_create: (who.role === 'ops' || who.role === 'staff') }), true;
  }
  if (p[2] === 'groups' && method === 'POST') {
    if (who.role !== 'ops' && who.role !== 'staff') throw forbid('إنشاء الجروب من الأوبريشن');
    if (ACTIVE.indexOf(String(o.status)) < 0) throw bad('النقلة مش مفتوحة — مينفعش يبدأ جروب عليها');
    let b = {}; try { b = (await readBody(req, 4000)) || {}; } catch (e) { throw bad('الطلب غير صالح'); }
    const want = Array.isArray(b.parties) && b.parties.length ? b.parties.map(String) : ['driver', 'client', 'ops'];
    const ps = participants(o).filter((x) => want.indexOf(x.role) >= 0);
    if (!ps.length) throw bad('اختار طرف واحد على الأقل');
    const name = String(b.name || '').trim().slice(0, 60) || ('جروب ' + o.code);
    const at = D.now();
    const ins = D.db.prepare('INSERT INTO trip_chat_groups(op,name,created_by,created_at) VALUES(?,?,?,?)').run(o.code, name, u.id, at);
    const gid = Number(ins.lastInsertRowid);
    const st = D.db.prepare('INSERT INTO trip_chat_group_members(group_id,user_id,role,added_at) VALUES(?,?,?,?)');
    for (const m of ps) st.run(gid, m.id, m.role, at);
    try { D.audit(u.username, 'chat_group_new', 'operations', o.code, { gid, parties: ps.map((x) => x.role) }); } catch (e) {}
    return send(res, 200, { ok: true, id: gid, groups: gList(o, u.id) }), true;
  }
  if (p[2] === 'g' && p[3]) {
    const g = grp(p[3]);
    if (!g) throw nf('الجروب غير موجود');
    const okScope = (String(g.op) === String(o.code)) || (String(g.op) === scopeOf(o));
    if (!okScope) throw nf('الجروب غير موجود');
    const myRole = grpMemberRole(g.id, u.id);
    if (g.kind === 'agent' && who.role === 'driver') throw forbid('السواق مش طرف في قناة العميل والوكيل');
    if (!myRole && who.role !== 'ops' && who.role !== 'staff' && who.role !== 'sales') throw forbid('مالكش صلاحية على الجروب ده');
    const open = grpOpen(g);
    if (p[4] === 'read' && method === 'POST') {
      let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { b = {}; }
      return send(res, 200, { ok: true, last: gMarkRead(g, u.id, b.last) }), true;
    }
    if (p[4] === 'unread' && method === 'POST') {
      let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { b = {}; }
      const r = gUnread(g, u.id, b.last);
      try { D.audit(u.username, 'chat_group_unread', 'operations', o.code, Object.assign({ gid: g.id }, r)); } catch (e) {}
      return send(res, 200, Object.assign({ ok: true }, r)), true;
    }
    if (method === 'POST' && !p[4]) {
      if (!open) throw bad('الجروب اتقفل — النقلة خلصت، مفيش رسايل جديدة');
      let b = {}; try { b = (await readBody(req, 4000)) || {}; } catch (e) { throw bad('الرسالة طويلة — الحد ' + MAX_LEN + ' حرف'); }
      const sc = scrub(b.body);
      if (!sc.body) throw bad('الرسالة فاضية');
      if (sc.body.length > MAX_LEN) throw bad('الرسالة أطول من ' + MAX_LEN + ' حرف');
      const at = D.now();
      const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at,group_id) VALUES(?,?,?,?,?,?,?,'msg',?,?)").run(o.code, u.id, String(u.username || ''), myRole || who.role, sc.body, sc.redacted ? 1 : 0, b.quick ? 1 : 0, at, g.id);
      const id = Number(ins.lastInsertRowid);
      gMarkRead(g, u.id, id);
      const others = grpMembers(g.id).filter((m) => m.user_id !== u.id).map((m) => m.user_id);
      if (others.length) notifyChat(others, o.code, { title: g.name + ' — ' + o.code, body: (LABEL[myRole || who.role] || '') + ': ' + sc.body.slice(0, 80), url: '/chat.html?op=' + encodeURIComponent(o.code) + '&g=' + g.id, tag: 'tripchatg-' + g.id });
      try { D.audit(u.username, 'chat_group_send', 'operations', o.code, { gid: g.id, id, redacted: !!sc.redacted }); } catch (e) {}
      return send(res, 200, { ok: true, id, at, redacted: !!sc.redacted, body: sc.body }), true;
    }
    if (method === 'GET') {
      const since = url.searchParams.get('since');
      return send(res, 200, { group: { id: g.id, name: g.name, open, members: grpMembers(g.id).map((m) => ({ role: m.role, label: LABEL[m.role] || m.role })) }, me: { role: myRole || who.role, label: LABEL[myRole || who.role] || '' }, op: opCard(o), messages: gMsgs(g, since), rules: { max_len: MAX_LEN, no_edit: true, no_delete: true, no_phones: true, no_links: true, quick: QUICK[myRole || who.role] || [] } }), true;
    }
    throw bad('طلب غير معروف');
  }

  // GET /api/chat/<op>
  if (!p[2] && method === 'GET') {
    const since = Number(url && url.searchParams ? url.searchParams.get('since') : 0) || 0;
    const ur = unreadOf(o.code, u.id);
    if (!since) markRead(o.code, u.id, ur.last_id);
    return send(res, 200, { op: opCard(o), me: { role: who.role, label: LABEL[who.role] || '' }, parties: partyLabels(o), messages: msgs(o.code, since, o), unread: since ? ur.unread : 0, rules: { max_len: MAX_LEN, no_edit: true, no_delete: true, no_phones: true, no_links: true, quick: QUICK[who.role] || [] } }), true;
  }

  // POST /api/chat/<op>/audio  { name, data(base64), dur } — تسجيل صوتي (webm/opus أو mp4)
  if (p[2] === 'audio' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 8e6)) || {}; } catch (e) { throw bad('التسجيل كبير — الحد 5 ميجا'); }
    const dur = Math.round(Number(b.dur) || 0);
    if (!dur || dur < 1) throw bad('مدة التسجيل مش معروفة');
    if (dur > 120) throw bad('التسجيل أطول من دقيقتين');
    const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length) throw bad('التسجيل فاضي');
    if (buf.length > 5 * 1024 * 1024) throw bad('التسجيل أكبر من 5 ميجا');
    let ext = null, mime = '';
    if (buf.slice(0, 4).toString('hex') === '1a45dfa3') { ext = '.webm'; mime = 'audio/webm'; }
    else if (buf.slice(4, 8).toString('ascii') === 'ftyp') { ext = '.m4a'; mime = 'audio/mp4'; }
    if (!ext) throw bad('صيغة التسجيل غير مدعومة');
    const stored = require('node:crypto').randomBytes(16).toString('hex') + ext;
    fs.mkdirSync(EX.FILES_DIR, { recursive: true });
    fs.writeFileSync(path.join(EX.FILES_DIR, stored), buf, { mode: 0o600 });
    const at = D.now();
    const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at) VALUES(?,?,?,?,?,0,0,'audio',?)").run(o.code, u.id, String(u.username || ''), who.role, 'تسجيل صوتي', at);
    const id = Number(ins.lastInsertRowid);
    const ins2 = D.db.prepare('INSERT INTO trip_chat_files(chat_id,op,stored,thumb,mime,size,created_at,dur) VALUES(?,?,?,?,?,?,?,?)').run(id, o.code, stored, null, mime, buf.length, at, dur);
    const fid = Number(ins2.lastInsertRowid);
    try { D.audit(u.username, 'chat_audio', 'operations', o.code, { id, size: buf.length, dur, mime }); } catch (e) {}
    markRead(o.code, u.id, id);
    const ids = participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (ids.length) notifyChat(ids, o.code, { title: 'تسجيل صوتي — رحلة ' + o.code, body: (LABEL[who.role] || '') + ': تسجيل صوتي', url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'tripchat-' + o.code });
    return send(res, 200, { ok: true, id, at, kind: 'audio', audio: { id: fid, url: '/api/chat/file/' + fid, mime, size: buf.length, dur } }), true;
  }

  // POST /api/chat/<op>/loc  { lat, lng, label } — موقع (الإحداثيات في أعمدة مخصصة، بره فلتر الأرقام)
  if (p[2] === 'loc' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { throw bad('الطلب غير صالح'); }
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('إحداثيات غير صالحة');
    const lbl = String(scrub(String(b.label || '')).body || '').trim().slice(0, 120);
    const at = D.now();
    const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at,lat,lng,label) VALUES(?,?,?,?,?,0,0,'loc',?,?,?,?)").run(o.code, u.id, String(u.username || ''), who.role, lbl || 'موقع', at, lat, lng, lbl);
    const id = Number(ins.lastInsertRowid);
    try { D.audit(u.username, 'chat_loc', 'operations', o.code, { id }); } catch (e) {}
    markRead(o.code, u.id, id);
    const ids = participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (ids.length) notifyChat(ids, o.code, { title: 'موقع في محادثة رحلة ' + o.code, body: (LABEL[who.role] || '') + ': شارك موقعه', url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'tripchat-' + o.code });
    return send(res, 200, { ok: true, id, at, kind: 'loc', loc: { lat, lng, label: lbl } }), true;
  }

  // POST /api/chat/<op>/img  { name, data(base64) } — صورة كدليل (الأصل محفوظ + نسخة مضغوطة للعرض)
  if (p[2] === 'img' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 12e6)) || {}; } catch (e) { throw bad('الصورة كبيرة — الحد 8 ميجا'); }
    const up = EX.storeUpload(String(b.name || 'photo.jpg'), b.data, bad, ['.jpg', '.jpeg', '.png', '.webp']);
    let thumb = null;
    try {
      const out = up.stored.replace(/\.[^.]+$/, '') + '-sm.jpg';
      const r = spawnSync('/usr/bin/gm', ['convert', path.join(EX.FILES_DIR, up.stored), '-resize', '1600x1600>', '-quality', '78', path.join(EX.FILES_DIR, out)], { timeout: 25000 });
      if (r && r.status === 0 && fs.existsSync(path.join(EX.FILES_DIR, out))) thumb = out;
    } catch (e) { thumb = null; }
    // OCR على نسخة العرض بس — الأصل بيفضل زي ما هو
    let ocr = 'unavailable', ocrHits = 0, ocrRedacted = false;
    try {
      const scan = ocrScan(path.join(EX.FILES_DIR, thumb || up.stored));
      if (scan.ok) {
        ocr = scan.hits ? 'redacted' : 'clean';
        ocrHits = scan.hits || 0;
        if (scan.hits) { ocrRedacted = ocrBlur(path.join(EX.FILES_DIR, thumb || up.stored), scan.boxes); if (!ocrRedacted) ocr = 'found-not-redacted'; }
      }
    } catch (e) { ocr = 'unavailable'; }
    const at = D.now();
    const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at) VALUES(?,?,?,?,?,?,0,'img',?)").run(o.code, u.id, String(u.username || ''), who.role, up.name, ocrHits ? 1 : 0, at);
    const id = Number(ins.lastInsertRowid);
    const ins2 = D.db.prepare('INSERT INTO trip_chat_files(chat_id,op,stored,thumb,mime,size,created_at) VALUES(?,?,?,?,?,?,?)').run(id, o.code, up.stored, thumb, up.mime, up.size, at);
    const fid = Number(ins2.lastInsertRowid);
    try { D.audit(u.username, 'chat_img', 'operations', o.code, { id, size: up.size, mime: up.mime, thumb: !!thumb, ocr, ocrHits }); } catch (e) {}
    markRead(o.code, u.id, id);
    const ids = participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (ids.length) notifyChat(ids, o.code, { title: 'صورة في محادثة رحلة ' + o.code, body: (LABEL[who.role] || '') + ': صورة جديدة', url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'tripchat-' + o.code });
    return send(res, 200, { ok: true, id, at, kind: 'img', img: { id: fid, url: '/api/chat/file/' + fid, orig_url: '/api/chat/file/' + fid + '?orig=1', mime: up.mime, size: up.size }, compressed: !!thumb, ocr, ocr_redacted: ocrRedacted }), true;
  }

  // POST /api/chat/<op>
  if (!p[2] && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 8000)) || {}; } catch (e) { throw bad('الرسالة طويلة — الحد ' + MAX_LEN + ' حرف'); }
    const raw = String(b.body || '');
    if (!raw.trim()) throw bad('اكتب رسالة الأول');
    if (raw.length > MAX_LEN) throw bad('الرسالة طويلة — الحد ' + MAX_LEN + ' حرف');
    const sc = scrub(raw);
    if (!sc.body) throw bad('الرسالة بعد الحجب فاضية — اكتب نص عادي');
    const quick = !!b.quick && (QUICK[who.role] || []).includes(sc.body) ? 1 : 0;
    const at = D.now();
    const r = D.db.prepare('INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,created_at) VALUES(?,?,?,?,?,?,?,?)').run(o.code, u.id, String(u.username || ''), who.role, sc.body, sc.redacted ? 1 : 0, quick, at);
    const id = Number(r.lastInsertRowid);
    try { D.audit(u.username, 'chat_send', 'operations', o.code, { id, role: who.role, redacted: sc.redacted }); } catch (e) {}
    markRead(o.code, u.id, id);
    const ids = participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (ids.length) {
      const preview = sc.body.length > 90 ? sc.body.slice(0, 90) + '…' : sc.body;
      notifyChat(ids, o.code, { title: 'رسالة جديدة — رحلة ' + o.code, body: (LABEL[who.role] || '') + ': ' + preview, url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'tripchat-' + o.code });
    }
    return send(res, 200, { ok: true, id, at, body: sc.body, redacted: sc.redacted, warn: sc.redacted ? 'الأرقام والروابط بتتحجب في المحادثة — الرسالة اتحفظت من غيرها.' : null }), true;
  }

  throw nf('المسار غير موجود');
}

module.exports = { route, scrub, ensure, whoami, access, participants };
