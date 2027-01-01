'use strict';
// دردشة الرحلة (قرار محمد 2026-12-08): محادثة واحدة لكل رحلة بين السواق والعميل وموظف الأوبريشن.
//   GET  /api/chat/trips            رحلات المستخدم التي له فيها محادثة + آخر رسالة + عدد غير المقروء
//   GET  /api/chat/unread           عدّاد للشاشة (رقم واحد)
//   GET  /api/chat/<op>?since=<id>  الرسائل (سواق/عميل/أوبريشن بس)
//   POST /api/chat/<op>             إرسال رسالة { body }
//   POST /api/chat/<op>/read        تعليم كمقروء { last }
//   GET  /api/chat/<op>/evidence    نسخة كاملة للمحادثة كدليل (الأوبريشن بس) — لشاشة النزاعات
//
// قواعد ثابتة:
//   • الرسائل محفوظة مع الرحلة للأبد: لا تعديل ولا حذف — trigger في قاعدة البيانات يرفض UPDATE/DELETE.
//   • ممنوع تبادل أرقام تليفونات ولا روابط خارجية: تُحجب قبل الحفظ (تُحفظ محجوبة) وتُعلَّم في الرد.
//   • الأطراف: سواق الرحلة + عميل الشحنة + موظفي الأوبريشن. الأدمن ليس طرفًا إلا بمنحة صريحة في trip_chat_grants.
//   • لا صور ولا مرفقات في هذه النسخة (المرحلة الثانية).
const D = require('./db'); const K = require('./compute'); const AP = require('./approve'); const PT = require('./portal'); const NT = require('./notify');
const EX = require('./extras');
const fs = require('node:fs'); const path = require('node:path'); const { spawnSync } = require('node:child_process');

const MAX_LEN = 1000;
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const LABEL_EN = { driver: 'Driver', client: 'Client', ops: 'Operations', sales: 'Sales', agent: 'Agent', system: 'System' };
const LABEL = { driver: 'السائق', client: 'العميل', ops: 'العمليات', sales: 'المبيعات', agent: 'الوكيل', system: 'النظام' };
// أزرار الرد السريع (قرار Main 2026-12-08): نص فقط — لا تغيّر حالة الرحلة ولا تسجل استلام. التسليم بيد الأوبريشن.
const QUICK = { driver: ['وصلت', 'مستني', 'تأخير'], client: ['استلمت الشحنة', 'توجد مشكلة'] };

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
  // مقروء لكل رسالة ولكل طرف (من قرأ ومتى) — ليس جزءًا من الدليل، فمسموح أن يُزال لما يعلّم الطرف المحادثة غير مقروء
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_seen (chat_id INTEGER NOT NULL, op TEXT NOT NULL, user_id INTEGER NOT NULL, at TEXT NOT NULL, PRIMARY KEY(chat_id, user_id))`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_chat_seen_op ON trip_chat_seen(op, user_id)').run();
  // جروبات المحادثة على النقلة
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, name TEXT NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, closed_at TEXT)`).run();
  // WB-04: مكالمة صوتية جوه محادثة الرحلة — إشارات WebRTC بس، الصوت نفسه بين الأجهزة (مش بيمر على السيرفر)
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT NOT NULL, gid INTEGER NOT NULL DEFAULT 0, from_user INTEGER NOT NULL, from_role TEXT, to_user INTEGER, state TEXT NOT NULL DEFAULT 'ringing', created_at TEXT NOT NULL, answered_at TEXT, ended_at TEXT, ended_by INTEGER)`).run();
  D.db.prepare(`CREATE INDEX IF NOT EXISTS ix_trip_calls_op ON trip_calls(op, state)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_call_signals (id INTEGER PRIMARY KEY AUTOINCREMENT, call_id INTEGER NOT NULL, from_user INTEGER NOT NULL, kind TEXT NOT NULL, payload TEXT, created_at TEXT NOT NULL)`).run();
  D.db.prepare(`CREATE INDEX IF NOT EXISTS ix_trip_call_signals ON trip_call_signals(call_id, id)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_group_members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL, added_at TEXT NOT NULL, PRIMARY KEY(group_id, user_id))`).run();
  if (!D.db.prepare('PRAGMA table_info(trip_chat)').all().some((c) => c.name === 'group_id')) D.db.exec('ALTER TABLE trip_chat ADD COLUMN group_id INTEGER NOT NULL DEFAULT 0');
  if (!D.db.prepare('PRAGMA table_info(trip_chat_groups)').all().some((c) => c.name === 'kind')) D.db.exec("ALTER TABLE trip_chat_groups ADD COLUMN kind TEXT NOT NULL DEFAULT 'custom'");
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_grants (op TEXT NOT NULL, user_id INTEGER NOT NULL, by_user TEXT, at TEXT, PRIMARY KEY(op, user_id))`).run();
  // صور المحادثة: الأصل محفوظ + نسخة مضغوطة للعرض. لا تعديل ولا حذف مثل الرسائل
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_chat_files (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, op TEXT NOT NULL, stored TEXT NOT NULL, thumb TEXT, mime TEXT, size INTEGER, created_at TEXT NOT NULL)`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_chat_files_chat ON trip_chat_files(chat_id)').run();
  try { D.db.prepare(`CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_update BEFORE UPDATE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END`).run(); } catch (e) {
    console.error('[swallow-fixed] chat.js:58 — الكتابة فشلت:', e && e.message);
}
  try { D.db.prepare(`CREATE TRIGGER IF NOT EXISTS tr_trip_chat_files_no_delete BEFORE DELETE ON trip_chat_files BEGIN SELECT RAISE(ABORT, 'trip chat file is immutable'); END`).run(); } catch (e) {
    console.error('[swallow-fixed] chat.js:59 — الكتابة فشلت:', e && e.message);
}
  if (!D.db.prepare('PRAGMA table_info(trip_chat)').all().some((c) => c.name === 'kind')) D.db.exec("ALTER TABLE trip_chat ADD COLUMN kind TEXT NOT NULL DEFAULT 'msg'");
  // واتساب (٢٠ ديسمبر ٢٠٢٦): الرد على رسالة + الموقع + مدة الصوت — أعمدة زيادة بس، لا مساس بالقديم
  { const tc = D.db.prepare('PRAGMA table_info(trip_chat)').all().map((c) => c.name);
    if (!tc.includes('reply_to')) D.db.exec('ALTER TABLE trip_chat ADD COLUMN reply_to INTEGER NOT NULL DEFAULT 0');
    if (!tc.includes('lat')) D.db.exec('ALTER TABLE trip_chat ADD COLUMN lat REAL');
    if (!tc.includes('lng')) D.db.exec('ALTER TABLE trip_chat ADD COLUMN lng REAL');
    if (!tc.includes('dur')) D.db.exec('ALTER TABLE trip_chat ADD COLUMN dur INTEGER NOT NULL DEFAULT 0'); }
  // التسليم على نفس جدول المقروء (عمود واحد) — مصدر حقيقة واحد للعلامات: ✓ اتبعتت · ✓✓ اتوصلت · ✓✓ زرقا اتقرت
  { const sn = D.db.prepare('PRAGMA table_info(trip_chat_seen)').all().map((c) => c.name);
    if (!sn.includes('delivered_at')) D.db.exec('ALTER TABLE trip_chat_seen ADD COLUMN delivered_at TEXT'); }
  // الدليل: الرسائل لا تُعدَّل ولا تُمسح — القاعدة نفسها ترفض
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
  try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); return r ? String(r.code) : ''; } catch (e) { return ''; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
}
function whoami(u) {
  if (!u) return null;
  const dc = driverCodeOf(u);
  if (dc) return { role: 'driver', code: dc, id: u.id, username: u.username };
  if (u.role === PT.ROLE) {
    let p = null; try { p = D.db.prepare('SELECT * FROM parties WHERE code=?').get(String(u.party || '')); } catch (e) { p = null; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (!p) return null;
    let kind = 'client'; try { kind = PT.kindOf(p); } catch (e) { kind = 'client'; }
    return { role: kind === 'client' ? 'client' : kind, code: String(p.code), id: u.id, username: u.username };
  }
  if (u.role === 'operations') return { role: 'ops', code: '', id: u.id, username: u.username };
  return { role: 'staff', code: '', id: u.id, username: u.username };   // أدمن/غيره: ليس طرفًا إلا بمنحة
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
    const lead = !!(u.lead || require('./roles').fullRole(u) === 'ops_mgr');
    let tOps = ''; try { const t = D.db.prepare('SELECT ops_emp FROM trucks WHERE code=?').get(String(o.truck || '')); tOps = t && t.ops_emp ? String(t.ops_emp) : ''; } catch (e) {}   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    const creator = String(o.created_by || '') === String(u.username || '');
    if (lead || creator || !tOps || (emp && tOps === emp)) return { who, o, label: LABEL.ops };
    return null;   // ليس مكلّفًا على هذه النقلة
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
function participants(o) {   // 2026-12-08: أطراف النقلة فقط — لا كل الأقسام وكل الموردين
  const ids = [];
  const dcode = String(o.driver || '');
  if (dcode) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role='driver' AND party=?").all(dcode)) ids.push({ id: r.id, role: 'driver' });
  const ccode = String(o.client || '');
  if (ccode) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role='portal' AND party=?").all(ccode)) ids.push({ id: r.id, role: 'client' });
  let tOps = ''; try { const t = D.db.prepare('SELECT ops_emp FROM trucks WHERE code=?').get(String(o.truck || '')); tOps = t && t.ops_emp ? String(t.ops_emp) : ''; } catch (e) {}   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  // 2026-12-08 (قرار محمد): لو الشاحنة غير متكلف عليها أحد، كل موظفي الأوبريشن النشطين أطراف — نفس منطق access()
  if (tOps) for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('operations','ops_mgr') AND employee=?").all(tOps)) ids.push({ id: r.id, role: 'ops' });
  else for (const r of D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('operations','ops_mgr')").all()) ids.push({ id: r.id, role: 'ops' });
  let sEmp = ''; try { const cp = D.db.prepare('SELECT sales_emp FROM parties WHERE code=?').get(String(o.client || '')); sEmp = cp && cp.sales_emp ? String(cp.sales_emp) : ''; } catch (e) {}   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  // نفس المنطق للمبيعات: إن لم يكن على العميل مندوب، فكل مندوبي المبيعات النشطين أطراف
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
  for (const f of q) out[f.chat_id] = { id: f.id, url: '/api/chat/file/' + f.id, orig_url: '/api/chat/file/' + f.id + '?orig=1', mime: f.mime || '', size: f.size || 0 };
  return out;
}
// حزمة الرسالة الواحدة: الفقاعة + الرد + العلامة + المرفق + الموقع
function pack(rows, seen, roles, scopeSql, scopeArgs) {
  const fileKinds = ['img', 'voice', 'doc'];
  const files = imgOf(rows.filter((r) => fileKinds.indexOf(r.kind || 'msg') >= 0).map((r) => r.id));
  const rid = Array.from(new Set(rows.map((r) => +r.reply_to || 0).filter(Boolean)));
  const rep = {};
  if (rid.length) {
    try {
      const q = D.db.prepare(`SELECT id,role,body,kind FROM trip_chat WHERE id IN (${rid.map(() => '?').join(',')}) AND ${scopeSql}`).all(...rid, ...scopeArgs);
      for (const x of q) rep[x.id] = { id: x.id, role: x.role, who: LABEL[x.role] || x.role, snippet: snippetOf(x) };
    } catch (e) {}
  }
  return rows.map((r) => {
    const s = seen[r.id];
    return { id: r.id, role: r.role, who: LABEL[r.role] || LABEL.ops, body: r.body, at: r.created_at, quick: !!r.quick, redacted: !!r.redacted, kind: r.kind || 'msg', img: files[r.id] || null, file: files[r.id] || null, lat: r.lat == null ? null : +r.lat, lng: r.lng == null ? null : +r.lng, dur: +r.dur || 0, reply: (+r.reply_to && rep[+r.reply_to]) || null, reply_to: +r.reply_to || 0, status: statusOf(r.role, s, roles), readers: (s && s.readers) || [] };
  });
}
function replyCheck(id, scopeSql, args) {
  if (!id) return 0;
  try { const r = D.db.prepare(`SELECT id FROM trip_chat WHERE id=? AND ${scopeSql}`).get(+id, ...args); return r ? +id : 0; } catch (e) { return 0; }
}
// حفظ مرفقات المحادثة (صوت/مستند) + الموقع — نفس جدول الملفات المحفوظة كدليل
const VOICE_MAX = 12 * 1024 * 1024;
const VOICE_MAGIC = {
  'audio/webm': (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  'audio/ogg': (b) => b.subarray(0, 4).toString('latin1') === 'OggS',
  'audio/mp4': (b) => b.subarray(4, 8).toString('latin1') === 'ftyp',
  'audio/mpeg': (b) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
};
const VOICE_EXT = { 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/mpeg': '.mp3' };
function saveVoice(b, bad) {
  let mime = String((b && b.mime) || '').toLowerCase().split(';')[0].trim();
  if (!VOICE_MAGIC[mime]) mime = 'audio/webm';
  const buf = Buffer.from(String((b && b.data) || '').replace(/^data:[^,]*,/, ''), 'base64');
  if (!buf.length) throw bad('التسجيل فاضي');
  if (buf.length > VOICE_MAX) throw bad('التسجيل أطول من ١٢ ميجا — سجّل مقطع أقصر');
  if (!VOICE_MAGIC[mime](buf)) throw bad('محتوى التسجيل لا يطابق نوعه');
  const stored = require('node:crypto').randomBytes(16).toString('hex') + VOICE_EXT[mime];
  fs.mkdirSync(EX.FILES_DIR, { recursive: true });
  fs.writeFileSync(path.join(EX.FILES_DIR, stored), buf, { mode: 0o600 });
  return { stored, mime, size: buf.length };
}
function snippetOf(x) {
  const k = x.kind || 'msg';
  if (k === 'img') return '📷 صورة';
  if (k === 'voice') return '🎤 رسالة صوتية';
  if (k === 'doc') return '📎 مستند: ' + String(x.body || '');
  if (k === 'loc') return '📍 موقع على الخريطة';
  return String(x.body || '').slice(0, 120);
}
function msgs(code, since, o) {
  ensure();
  const rows = since
    ? D.db.prepare('SELECT * FROM trip_chat WHERE op=? AND group_id=0 AND id>? ORDER BY id').all(String(code), +since || 0)
    : D.db.prepare('SELECT * FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id').all(String(code));
  const seen = o ? seenOf(code, o) : {};
  const roles = o ? Array.from(new Set(participants(o).map((p) => p.role))) : [];
  return pack(rows, seen, roles, 'op=? AND group_id=0', [String(code)]);
}
function unreadOf(code, uid) {
  ensure();
  const r = D.db.prepare('SELECT last_id FROM trip_chat_read WHERE op=? AND user_id=?').get(String(code), uid);
  const last = r ? +r.last_id : 0;
  const m = D.db.prepare("SELECT COUNT(*) FILTER (WHERE kind<>'sys') n, COALESCE(MAX(id),0) mx FROM trip_chat WHERE op=? AND group_id=0 AND id>?").get(String(code), last);
  return { unread: m ? m.n : 0, last_id: m ? m.mx : 0, seen: last };
}
function markRead(code, uid, last) {
  ensure();
  const m = D.db.prepare('SELECT COALESCE(MAX(id),0) mx FROM trip_chat WHERE op=? AND group_id=0').get(String(code));
  const v = Math.min(+last || 0, m ? m.mx : 0);
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MAX(last_id,excluded.last_id), at=excluded.at').run(String(code), uid, v, D.now());
  try { D.db.prepare('INSERT INTO trip_chat_seen(chat_id,op,user_id,at,delivered_at) SELECT id,op,?,?,? FROM trip_chat WHERE op=? AND group_id=0 AND id<=? AND user_id<>? ON CONFLICT(chat_id,user_id) DO UPDATE SET at=excluded.at, delivered_at=COALESCE(trip_chat_seen.delivered_at, excluded.delivered_at)').run(uid, D.now(), D.now(), String(code), v, uid); } catch (e) {
    console.error('[swallow-fixed] chat.js:275 — الكتابة فشلت:', e && e.message);
}
  return v;
}
// التسليم: جهاز الطرف سحب الرسالة فعلًا — نفس جدول المقروء بعمود delivered_at (قراءة ضمنًا = تسليم)
function markDelivered(key, uid, upTo, groupId) {
  try {
    const at = D.now();
    if (groupId) D.db.prepare("INSERT INTO trip_chat_seen(chat_id,op,user_id,at,delivered_at) SELECT id,?,?,'',? FROM trip_chat WHERE group_id=? AND id<=? AND user_id<>? ON CONFLICT(chat_id,user_id) DO UPDATE SET delivered_at=COALESCE(trip_chat_seen.delivered_at, excluded.delivered_at)").run(String(key), uid, at, +groupId, +upTo || 0, uid);
    else D.db.prepare("INSERT INTO trip_chat_seen(chat_id,op,user_id,at,delivered_at) SELECT id,?,?,'',? FROM trip_chat WHERE op=? AND group_id=0 AND id<=? AND user_id<>? ON CONFLICT(chat_id,user_id) DO UPDATE SET delivered_at=COALESCE(trip_chat_seen.delivered_at, excluded.delivered_at)").run(String(key), uid, at, String(key), +upTo || 0, uid);
  } catch (e) {
    console.error('[swallow-fixed] chat.js:280 — الكتابة فشلت:', e && e.message);
}
}
// علامة الرسالة: ✓ اتبعتت · ✓✓ اتوصلت · ✓✓ زرقا اتقرت (القراءة/التسليم لأدوار الأطراف التانية)
function statusOf(role, s, roles) {
  if (String(role) === 'system') return '';
  const others = (roles || []).filter((x) => x !== String(role));
  if (!others.length) return 'sent';
  const rd = (s && s.readRoles) || {}, dl = (s && s.delivRoles) || {};
  if (others.every((x) => rd[x])) return 'read';
  if (others.every((x) => dl[x])) return 'delivered';
  return 'sent';
}
// مؤشر «بيكتب…» — في الذاكرة بس: حالة عابرة، مش دليل ومش جزء من الرحلة
const TYPING = new Map();
function noteTyping(key, uid, role) {
  try { const m = TYPING.get(key) || {}; m[uid] = { role: String(role || ''), at: Date.now() }; TYPING.set(key, m);
    if (TYPING.size > 500) { const cut = Date.now() - 30000; for (const [k, v] of TYPING) { for (const id of Object.keys(v)) if (v[id].at < cut) delete v[id]; if (!Object.keys(v).length) TYPING.delete(k); } } } catch (e) {}
}
function typingOf(key, uid) {
  try { const m = TYPING.get(key) || {}; const cut = Date.now() - 6000; const out = [];
    for (const id of Object.keys(m)) { if (+id === +uid) continue; if (m[id].at < cut) continue; out.push({ role: m[id].role, label: LABEL[m[id].role] || m[id].role }); }
    return out; } catch (e) { return []; }
}
// تعليم المحادثة غير مقروءة من رسالة معينة (last) — بيمسح علامات المقروء من الرسالة دي وطالع
function markUnread(code, uid, from) {
  ensure();
  const m = D.db.prepare('SELECT COALESCE(MIN(id),0) mn, COALESCE(MAX(id),0) mx FROM trip_chat WHERE op=? AND group_id=0').get(String(code));
  const start = Math.max(+from || 0, m ? m.mn : 0);
  let n = 0;
  // ٢٠ ديسمبر: بدل الحذف — بنفضّي وقت القراءة ونسيب وقت التسليم (تعليم غير مقروء ما يلغيش وصول الرسالة)
  try { n = D.db.prepare("UPDATE trip_chat_seen SET at='' WHERE op=? AND user_id=? AND chat_id>=? AND at<>''").run(String(code), uid, start).changes; } catch (e) { n = 0; }
  const keep = Math.max(0, start - 1);
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MIN(last_id,excluded.last_id), at=excluded.at').run(String(code), uid, keep, D.now());
  return { from: start, cleared: n };
}
function seenOf(code, o) {
  const out = {};
  try {
    const role = {};
    for (const p of participants(o)) role[p.id] = p.role;
    for (const r of D.db.prepare('SELECT chat_id,user_id,at,delivered_at FROM trip_chat_seen WHERE op=?').all(String(code))) {
      const rr = role[r.user_id] || 'ops';
      const e = out[r.chat_id] = out[r.chat_id] || { readers: [], readRoles: {}, delivRoles: {} };
      if (r.delivered_at || r.at) e.delivRoles[rr] = true;
      if (r.at) { e.readRoles[rr] = true; e.readers.push({ role: rr, label: LABEL[rr] || rr, at: r.at }); }
    }
  } catch (e) {}
  return out;
}
// ===== جروبات المحادثة على النقلة =====
// ===== رسائل النظام (2026-12-15، قرار محمد): مقروءة فقط، لا تُعدّ في عدّاد غير المقروء =====
function sys(opCode, text) {
  try {
    ensure();
    const code = String(opCode || '').trim(); const body = String(text || '').trim().slice(0, 500);
    if (!code || !body) return 0;
    const last = D.db.prepare('SELECT body, kind FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id DESC LIMIT 1').get(code);
    if (last && last.kind === 'sys' && String(last.body) === body) return 0;
    D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,created_at,kind,group_id) VALUES(?,?,?,?,?,0,0,?,'sys',0)").run(code, 0, 'system', 'system', body, D.now());
    return 1;
  } catch (e) { return 0; }
}

function grp(gid) { try { return D.db.prepare('SELECT * FROM trip_chat_groups WHERE id=?').get(+gid) || null; } catch (e) { return null; } }
function grpMembers(gid) { try { return D.db.prepare('SELECT user_id, role FROM trip_chat_group_members WHERE group_id=?').all(+gid); } catch (e) { return []; } }
function grpMemberRole(gid, uid) { try { const m = D.db.prepare('SELECT role FROM trip_chat_group_members WHERE group_id=? AND user_id=?').get(+gid, uid); return m ? m.role : ''; } catch (e) { return ''; } }
function grpOpen(g) {
  if (!g) return false;
  if (g.closed_at) return false;
  try {
    const s = String(g.op || '');
    if (s.indexOf('TRIP:') === 0) {
      const r = D.db.prepare('SELECT status FROM operations WHERE code=?' + D.noTest('operations')).get(s.slice(5));
      return !!(r && ACTIVE.indexOf(String(r.status)) >= 0);
    }
    if (s.indexOf('PROJ:') === 0) {
      const q = D.db.prepare('SELECT COUNT(*) n FROM operations o JOIN offers f ON f.code=o.offer WHERE f.project=? AND o.status IN (' + ACTIVE.map(() => '?').join(',') + ')' + D.noTest('operations', 'o')).get(s.slice(5), ...ACTIVE);
      return !!(q && q.n > 0);
    }
    const r2 = D.db.prepare('SELECT status FROM operations WHERE code=?' + D.noTest('operations')).get(s);
    return !!(r2 && ACTIVE.indexOf(String(r2.status)) >= 0);
  } catch (e) { return true; }
}
function gkey(g) { return String(g.op) + '#g' + g.id; }
function gSeen(g) {
  const out = {};
  try {
    const role = {};
    for (const m of grpMembers(g.id)) role[m.user_id] = m.role;
    for (const r of D.db.prepare('SELECT chat_id,user_id,at,delivered_at FROM trip_chat_seen WHERE op=?').all(gkey(g))) {
      const rr = role[r.user_id] || 'ops';
      const e = out[r.chat_id] = out[r.chat_id] || { readers: [], readRoles: {}, delivRoles: {} };
      if (r.delivered_at || r.at) e.delivRoles[rr] = true;
      if (r.at) { e.readRoles[rr] = true; e.readers.push({ role: rr, label: LABEL[rr] || rr, at: r.at }); }
    }
  } catch (e) {}
  return out;
}
function gMsgs(g, since) {
  ensure();
  const rows = since
    ? D.db.prepare('SELECT * FROM trip_chat WHERE group_id=? AND id>? ORDER BY id').all(g.id, +since || 0)
    : D.db.prepare('SELECT * FROM trip_chat WHERE group_id=? ORDER BY id').all(g.id);
  const seen = gSeen(g);
  const roles = Array.from(new Set(grpMembers(g.id).map((m) => m.role)));
  return pack(rows, seen, roles, 'group_id=?', [g.id]);
}
function gMarkRead(g, uid, last) {
  const m = D.db.prepare('SELECT COALESCE(MAX(id),0) mx FROM trip_chat WHERE group_id=?').get(g.id);
  const v = Math.min(+last || 0, m ? m.mx : 0);
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MAX(last_id,excluded.last_id), at=excluded.at').run(gkey(g), uid, v, D.now());
  try { D.db.prepare('INSERT INTO trip_chat_seen(chat_id,op,user_id,at,delivered_at) SELECT id,?,?,?,? FROM trip_chat WHERE group_id=? AND id<=? AND user_id<>? ON CONFLICT(chat_id,user_id) DO UPDATE SET at=excluded.at, delivered_at=COALESCE(trip_chat_seen.delivered_at, excluded.delivered_at)').run(gkey(g), uid, D.now(), D.now(), g.id, v, uid); } catch (e) {
    console.error('[swallow-fixed] chat.js:395 — الكتابة فشلت:', e && e.message);
}
  return v;
}
function gUnread(g, uid, from) {
  const m = D.db.prepare('SELECT COALESCE(MIN(id),0) mn FROM trip_chat WHERE group_id=?').get(g.id);
  const start = Math.max(+from || 0, m ? m.mn : 0);
  let n = 0;
  try { n = D.db.prepare("UPDATE trip_chat_seen SET at='' WHERE op=? AND user_id=? AND chat_id>=? AND at<>''").run(gkey(g), uid, start).changes; } catch (e) { n = 0; }
  D.db.prepare('INSERT INTO trip_chat_read(op,user_id,last_id,at) VALUES(?,?,?,?) ON CONFLICT(op,user_id) DO UPDATE SET last_id=MIN(last_id,excluded.last_id), at=excluded.at').run(gkey(g), uid, Math.max(0, start - 1), D.now());
  return { from: start, cleared: n };
}
// UJ-CHAT-CLOSE: الحالات اللي بتقفل المحادثة على الأطراف (التشغيل لسه بيكتب)
const CLOSED_STATES = ['مقفلة مالياً', 'ملغاة'];
// القنوات الثابتة في كل رحلة: قناة الرحلة + قناة العميل والوكيل (من غير السواق)
const CHANNELS = [
  { kind: 'trip', name: 'قناة الرحلة', roles: ['driver', 'client', 'ops', 'sales'] },
  { kind: 'agent', name: 'قناة العميل والوكيل', roles: ['client', 'agent', 'ops', 'sales'] }
];
function projectOf(o) {
  try {
    const r = D.db.prepare('SELECT f.project FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE o.code=?').get(String(o.code));   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    return r && r.project ? String(r.project) : '';
  } catch (e) { return ''; }
}
function scopeOf(o) { const p = projectOf(o); return p ? ('PROJ:' + p) : ('TRIP:' + String(o.code)); }
function agentPartyOf(o) {
  try {
    const r = D.db.prepare('SELECT agent FROM parties WHERE code=?').get(String(o.client || ''));   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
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
    for (const m of want) { try { st.run(g.id, m.id, m.role, D.now()); } catch (e) {
    console.error('[swallow-fixed] chat.js:444 — الكتابة فشلت:', e && e.message);
} }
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

// 2026-12-15 (طلب محمد): أسماء الأماكن مع الأكواد — نفس شكل /api/portal/home
// PLACE-NAME-I18N (١ يناير ٢٠٢٧): الاسم على لغة المستخدم المحفوظة (user_prefs — clientprefs)، والعربي هو الافتراضي.
//   وبنبعت التوأم الإنجليزي كمان عشان العميل يقدر يختار من غير ما نفترض لغته من المتصفح (قرار UI-204).
const placeNameOf = (v, lang) => { const x = String(v || '').trim(); if (!x) return ''; try { const D2 = require('./db'); const N = require('./names'); const r = D2.db.prepare('SELECT ' + N.placeCols(D2) + ' FROM places WHERE code=?').get(x); return (r && N.placePick(r, lang)) || (r && r.name ? String(r.name) : x); } catch (e) { return x; } };
const uiLang = (u) => { try { return require('./clientprefs').get(u && u.id).lang === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } };
function opCard(o, lang) {
  const L = lang === 'en' ? 'en' : 'ar';
  const _fn = placeNameOf(o.from_place, L), _tn = placeNameOf(o.to_place, L);
  const _fnEn = placeNameOf(o.from_place, 'en'), _tnEn = placeNameOf(o.to_place, 'en');
  return { code: o.code, status: o.status, start_date: o.start_date || null, from_place: o.from_place || '', from_place_name: _fn, to_place: o.to_place || '', to_place_name: _tn, from_name: _fn, to_name: _tn,
    from_place_name_en: _fnEn, to_place_name_en: _tnEn, from_name_en: _fnEn, to_name_en: _tnEn,
    cargo: o.cargo || '', tons: o.tons ?? null, plate: o.plate || '' };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody } = ctx;
  // ممكن تتنادى من نقطة توجيه مبسّطة (notify) — فنكمّل الأدوات الناقصة هنا بدل ما نفترض وجودها
  // الأخطاء يجب أن تكون من نفس نوع HttpErr الخاص بالسيرفر (server.js يعمل instanceof)، فالذي غير موجود في ctx نبنيه من bad الخاص به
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
    } else if (who.role === 'driver') {
      list = c.R.operations.filter((o) => o.driver === who.code && AP.isApproved(o));
    } else if (who.role === 'client') {
      list = c.R.operations.filter((o) => o.client === who.code && AP.isApproved(o));
    } else list = [];
    const out = list.slice(0, 80).map((o) => {
      const last = D.db.prepare('SELECT id,role,body,kind,created_at FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id DESC LIMIT 1').get(o.code);
      const ur = unreadOf(o.code, u.id);
      return Object.assign(opCard(o, uiLang(u)), { cargo: o.cargo || null, client_name: who.role === 'driver' ? null : ((c.maps.par.get(String(o.client || '')) || {}).name || null), last: last ? { body: last.kind === 'img' ? '📷 صورة' : last.body, at: last.created_at, role: last.role } : null, unread: ur.unread, msgs: D.db.prepare('SELECT COUNT(*) n FROM trip_chat WHERE op=? AND group_id=0').get(o.code).n });
    }).sort((a, b) => String((b.last && b.last.at) || '').localeCompare(String((a.last && a.last.at) || '')) || String(b.start_date || '').localeCompare(String(a.start_date || '')));
    return send(res, 200, { me: { role: who.role, label: LABEL[who.role] || '' }, trips: out }), true;
  }

  // GET /api/chat/unread
  if (p[1] === 'unread' && method === 'GET') {
    let n = 0;
    try {
      const r = D.db.prepare(`SELECT COUNT(*) n FROM trip_chat m LEFT JOIN trip_chat_read r ON r.op=m.op AND r.user_id=? WHERE m.id > COALESCE(r.last_id,0) AND m.user_id<>? AND m.kind<>'sys'`).get(u.id, u.id);
      n = r ? r.n : 0;
    } catch (e) { n = 0; }
    return send(res, 200, { unread: n }), true;
  }

  // GET /api/chat/file/<id> — مرفق من المحادثة (الأطراف بس) أو الأصل بـ ?orig=1
  if (p[1] === 'file' && p[2] && method === 'GET') {
    const f = D.db.prepare('SELECT * FROM trip_chat_files WHERE id=?').get(+p[2]);
    if (!f) throw nf('المرفق غير موجود');
    if (!access(u, f.op)) throw forbid('ليس لك صلاحية على هذا المرفق');
    const orig = url.searchParams.get('orig') === '1';
    const file = orig || !f.thumb ? f.stored : f.thumb;
    const full = path.join(EX.FILES_DIR, path.basename(String(file || '')));
    if (!file || !fs.existsSync(full)) throw nf('الملف غير موجود على الخادم');
    const mime = String(f.mime || '');
    if (/^audio\//.test(mime) || /^video\//.test(mime)) {   // صوت/فيديو: يتشغل في المتصفح مش يتنزّل
      res.writeHead(200, { 'Content-Type': mime, 'Content-Length': fs.statSync(full).size, 'Content-Disposition': 'inline', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
      return fs.createReadStream(full).pipe(res), true;
    }
    const nm = orig || !f.thumb ? ('file' + (path.extname(f.stored) || '')) : 'photo.jpg';
    return EX.sendStored(res, url, file, nm, nf), true;
  }

  // /api/chat/<op>...
  const code = String(p[1] || '').trim();
  if (!code) throw nf('الرحلة غير محددة');
  const ax = access(u, code);
  if (!ax) { try { D.audit(u.username, 'chat_denied', 'operations', code, { path: String(url && url.pathname || '') }); } catch (e) {} throw forbid('ليس لديك صلاحية على محادثة هذه الرحلة'); }
  const o = ax.o;

  // GET /api/chat/<op>/evidence  (الأوبريشن بس — دليل النزاعات)
  if (p[2] === 'evidence' && method === 'GET') {
    if (who.role !== 'ops' && who.role !== 'staff') throw forbid('نسخة الدليل للأوبريشن بس');
    const rows = D.db.prepare('SELECT * FROM trip_chat WHERE op=? AND group_id=0 ORDER BY id').all(o.code);
    const imgs = imgOf(rows.filter((r) => ['img', 'voice', 'doc'].indexOf(r.kind || 'msg') >= 0).map((r) => r.id));
    const seen = seenOf(o.code, o);
    let chans = [];
    try {
      ensureChannels(o);
      const keys = [String(o.code), scopeOf(o)];
      chans = D.db.prepare(`SELECT * FROM trip_chat_groups WHERE op IN (${keys.map(() => '?').join(',')}) ORDER BY id`).all(...keys).map((g) => ({ id: g.id, name: g.name, kind: g.kind, scope: g.op, members: grpMembers(g.id).map((m) => LABEL[m.role] || m.role), messages: gMsgs(g, 0) }));
    } catch (e) { chans = []; }
    return send(res, 200, { op: opCard(o, uiLang(u)), parties: partyLabels(o), count: rows.length, channels: chans, messages: rows.map((r) => ({ id: r.id, role: r.role, username: r.username, body: r.body, at: r.created_at, quick: !!r.quick, redacted: !!r.redacted, kind: r.kind || 'msg', img: imgs[r.id] || null, file: imgs[r.id] || null, lat: r.lat == null ? null : +r.lat, lng: r.lng == null ? null : +r.lng, dur: +r.dur || 0, reply_to: +r.reply_to || 0, readers: (seen[r.id] && seen[r.id].readers) || [] })) }), true;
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
    return send(res, 200, { op: opCard(o, uiLang(u)), groups: gList(o, u.id), can_create: (who.role === 'ops' || who.role === 'staff') }), true;
  }
  if (p[2] === 'groups' && method === 'POST') {
    if (who.role !== 'ops' && who.role !== 'staff') throw forbid('إنشاء الجروب من الأوبريشن');
    if (ACTIVE.indexOf(String(o.status)) < 0) throw bad('النقلة غير مفتوحة — لا يمكن بدء مجموعة عليها');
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
    if (g.kind === 'agent' && who.role === 'driver') throw forbid('السائق ليس طرفًا في قناة العميل والوكيل');
    if (!myRole && who.role !== 'ops' && who.role !== 'staff' && who.role !== 'sales') throw forbid('ليس لديك صلاحية على هذه المجموعة');
    const open = grpOpen(g);
    if (p[4] === 'invite' && method === 'POST') {
      if (who.role !== 'ops' && who.role !== 'staff') throw forbid('الدعوة للمحادثة من الأوبريشن');
      let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { b = {}; }
      const want = Array.isArray(b.parties) && b.parties.length ? b.parties.map(String) : ['owner', 'agent'];
      const ids = [];
      const pushUsers = (partyCode, role) => { if (!partyCode) return; try { D.db.prepare('SELECT id FROM users WHERE active=1 AND party=?').all(String(partyCode)).forEach((r) => ids.push({ id: r.id, role })); } catch (e) {} };
      if (want.indexOf('owner') >= 0) { try { require('./linking').ownersOfTruck(o.truck).forEach((pc) => pushUsers(pc, 'owner')); } catch (e) {} }
      if (want.indexOf('agent') >= 0) { try { pushUsers(require('./linking').activeAgentOf(o.truck), 'agent'); } catch (e) {} }
      if (!ids.length) throw bad('لا يوجد حساب مستخدم للمالك أو الوكيل على هذه الشاحنة');
      const at = D.now(); let added = 0, skipped = 0;
      const stm = D.db.prepare('INSERT INTO trip_chat_group_members(group_id,user_id,role,added_at) VALUES(?,?,?,?) ON CONFLICT(group_id,user_id) DO NOTHING');
      for (const m of ids) { try { const r = stm.run(g.id, m.id, m.role, at); if (r.changes) added++; else skipped++; } catch (e) {
    console.error('[swallow-fixed] chat.js:613 — الكتابة فشلت:', e && e.message);
} }
      try { D.audit(u.username, 'chat_group_invite', 'operations', o.code, { gid: g.id, roles: want, added: added, already: skipped }); } catch (e) {}
      return send(res, 200, { ok: true, gid: g.id, added: added, already: skipped, members: grpMembers(g.id).length }), true;
    }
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
      if (!open) throw bad('اتقفلت المجموعة — انتهت النقلة، فلا رسائل جديدة');
      let b = {}; try { b = (await readBody(req, 4000)) || {}; } catch (e) { throw bad('الطلب غير صالح'); }
      const sc = scrub(b.body);
      if (!sc.body) throw bad('الرسالة فاضية');
      if (sc.body.length > MAX_LEN) throw bad('الرسالة أطول من ' + MAX_LEN + ' حرف');
      const at = D.now();
      const rp = replyCheck(b.reply_to, 'group_id=?', [g.id]);
      const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at,group_id,reply_to) VALUES(?,?,?,?,?,?,?,'msg',?,?,?)").run(o.code, u.id, String(u.username || ''), myRole || who.role, sc.body, sc.redacted ? 1 : 0, b.quick ? 1 : 0, at, g.id, rp);
      const id = Number(ins.lastInsertRowid);
      gMarkRead(g, u.id, id);
      const others = grpMembers(g.id).filter((m) => m.user_id !== u.id).map((m) => m.user_id);
      if (others.length) NT.safe(() => NT.notify(others, { title: g.name + ' — ' + require('./notifytext').tripLabel(o).ar, title_en: 'New message in a trip group — ' + require('./notifytext').tripLabel(o).en, body: (LABEL[myRole || who.role] || '') + ': ' + sc.body.slice(0, 80), body_en: (LABEL_EN[myRole || who.role] || '') + ': ' + sc.body.slice(0, 80), url: '/chat.html?op=' + encodeURIComponent(o.code) + '&g=' + g.id, tag: 'tripchatg-' + g.id , type: 'chat'}));
      try { D.audit(u.username, 'chat_group_send', 'operations', o.code, { gid: g.id, id, redacted: !!sc.redacted }); } catch (e) {}
      return send(res, 200, { ok: true, id, at, redacted: !!sc.redacted, body: sc.body, reply_to: rp }), true;
    }
    if (method === 'GET') {
      const since = url.searchParams.get('since');
      if (since) markDelivered(gkey(g), u.id, +since || 0, g.id);
      return send(res, 200, { group: { id: g.id, name: g.name, open, members: grpMembers(g.id).map((m) => ({ role: m.role, label: LABEL[m.role] || m.role })) }, me: { role: myRole || who.role, label: LABEL[myRole || who.role] || '' }, op: opCard(o, uiLang(u)), messages: gMsgs(g, since), typing: typingOf(gkey(g), u.id), rules: { max_len: MAX_LEN, no_edit: true, no_delete: true, no_phones: true, no_links: true, quick: QUICK[myRole || who.role] || [] } }), true;
    }
    throw bad('طلب غير معروف');
  }

  // GET /api/chat/<op>
  if (!p[2] && method === 'GET') {
    // ONE-CHAT-PER-TRIP (٢ يناير ٢٠٢٧): القناة الواحدة لكل رحلة كانت بتتعمل على /groups و/evidence بس،
    //   فكان ممكن الرحلة تتفتح وتتكلم من غير قناة أصلًا (trip_chat_groups = ٠ صف على تيست).
    //   الفتح نفسه بقت بتضمن القناة — والنداء متكرر بأمان (INSERT ... ON CONFLICT DO NOTHING).
    try { ensureChannels(o); } catch (e) { }
    const since = Number(url && url.searchParams ? url.searchParams.get('since') : 0) || 0;
    const ur = unreadOf(o.code, u.id);
    if (!since) markRead(o.code, u.id, ur.last_id);
    markDelivered(o.code, u.id, since || ur.last_id || 0, 0);   // وصول الرسايل لجهاز الطرف = ✓✓
    return send(res, 200, { op: opCard(o, uiLang(u)), me: { role: who.role, label: LABEL[who.role] || '' }, parties: partyLabels(o), messages: require('./reportblock').hideFor(u, msgs(o.code, since, o)), unread: since ? ur.unread : 0, typing: typingOf(String(o.code), u.id), rules: { max_len: MAX_LEN, no_edit: true, no_delete: true, no_phones: true, no_links: true, quick: QUICK[who.role] || [] } }), true;
  }

  // POST /api/chat/<op>/typing — «بيكتب…» (حالة عابرة في الذاكرة، مش دليل)
  if (p[2] === 'typing' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 2000)) || {}; } catch (e) { b = {}; }
    let tkey = String(o.code), trole = who.role;
    if (b.gid) { const g = grp(b.gid); if (g && (String(g.op) === String(o.code) || String(g.op) === scopeOf(o))) { tkey = gkey(g); trole = grpMemberRole(g.id, u.id) || who.role; } }
    noteTyping(tkey, u.id, trole);
    return send(res, 200, { ok: true }), true;
  }

  // POST /api/chat/<op>/img  { name, data(base64) } — صورة كدليل (الأصل محفوظ + نسخة مضغوطة للعرض)
  if (p[2] === 'img' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 12e6)) || {}; } catch (e) { throw bad('الصورة كبيرة — الحد ٨ ميجابايت'); }
    const _SRC = require('./imgsrc'); const _sm = _SRC.meta(b);   // حدود صور المحادثة بتتطبق بعد الحفظ (تحت)
    const _UP = require('./uploads'); _UP.checkExt(String(b.name || 'photo.jpg'), ['.jpg', '.jpeg', '.png', '.webp', '.heic'], bad);
    const _sha = _UP.hashOfB64(b.data);
    // 2026-12-15 (عيب: ٣ نسخ في نفس الثانية): الفحص وحده لا يكفي — يلزم حجز ذرّي قبل الحفظ
    if (_sha) { const _d = _UP.findByHash(_sha, o.code); if (_d && _d.attachment_id) { try { D.audit(u.username, 'chat_img_duplicate', 'operations', o.code, { sha256: _sha, kept: _d.attachment_id, why: 'same_sha_same_trip' }); } catch (e) { } return send(res, 200, { ok: true, duplicate: true, sha256: _sha, id: _d.attachment_id, message: 'هذه الصورة أُرسلت من قبل في المحادثة نفسها — لا نسخة أخرى.' }), true; }
      if (!_UP.claim(_sha, o.code, 'chat', o.code)) { const _d2 = _UP.findByHash(_sha, o.code); try { D.audit(u.username, 'chat_img_duplicate', 'operations', o.code, { sha256: _sha, kept: _d2 && _d2.attachment_id ? _d2.attachment_id : null, why: 'claim_race' }); } catch (e) { } return send(res, 200, { ok: true, duplicate: true, sha256: _sha, id: _d2 && _d2.attachment_id ? _d2.attachment_id : null, message: 'هذه الصورة أُرسلت من قبل في المحادثة نفسها — لا نسخة أخرى.' }), true; } }
    let up = null; try { up = EX.storeUpload(String(b.name || 'photo.jpg'), b.data, bad, ['.jpg', '.jpeg', '.png', '.webp']); } catch (e) { if (_sha) _UP.release(_sha, o.code); throw e; }
    try { _SRC.checkSize(require('node:path').join(EX.FILES_DIR, up.stored), up.size, 'chat', true); } catch (e) { if (_sha) _UP.release(_sha, o.code); try { require('node:fs').unlinkSync(require('node:path').join(EX.FILES_DIR, up.stored)); } catch (e2) {} throw e; }   // 2026-12-15: حد صور المحادثة
    // بعد الحجز: أي فشل أدناه يحرّر البصمة حتى تعمل إعادة المحاولة
    let thumb = null;
    try {
      const out = up.stored.replace(/\.[^.]+$/, '') + '-sm.jpg';
      const r = spawnSync('/usr/bin/gm', ['convert', path.join(EX.FILES_DIR, up.stored), '-resize', '1600x1600>', '-quality', '78', path.join(EX.FILES_DIR, out)], { timeout: 25000 });
      if (r && r.status === 0 && fs.existsSync(path.join(EX.FILES_DIR, out))) thumb = out;
    } catch (e) { thumb = null; }
    // OCR على نسخة العرض فقط — الأصل يبقى كما هو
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
    // 2026-12-15 (عطل: رسالة صورة من غير ملف = img:null): الرسالة والملف في معاملة واحدة — يا الاتنين يا ولا واحد
    let id = 0, fid = 0;
    try {
      D.tx(() => {
        const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at) VALUES(?,?,?,?,?,?,0,'img',?)").run(o.code, u.id, String(u.username || ''), who.role, up.name, ocrHits ? 1 : 0, at);
        id = Number(ins.lastInsertRowid);
        const ins2 = D.db.prepare('INSERT INTO trip_chat_files(chat_id,op,stored,thumb,mime,size,created_at,sha256) VALUES(?,?,?,?,?,?,?,?)').run(id, o.code, up.stored, thumb, up.mime, up.size, at, _sha);
        fid = Number(ins2.lastInsertRowid);
      });
    } catch (e) {
      if (_sha) _UP.release(_sha, o.code);
      try { require('node:fs').unlinkSync(require('node:path').join(EX.FILES_DIR, up.stored)); } catch (e2) { }
      if (thumb) { try { require('node:fs').unlinkSync(require('node:path').join(EX.FILES_DIR, thumb)); } catch (e3) { } }
      throw e;
    }
    try { D.audit(u.username, 'chat_img', 'operations', o.code, { id, size: up.size, mime: up.mime, thumb: !!thumb, ocr, ocrHits }); } catch (e) {}
    markRead(o.code, u.id, id);
    const ids = participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'صورة في محادثة ' + (require('./notifytext').tripLabel(o).ar || 'الرحلة'), title_en: 'Photo in trip chat ' + (require('./notifytext').tripLabel(o).en || ''), body: (LABEL[who.role] || '') + ': صورة جديدة', body_en: (LABEL_EN[who.role] || '') + ': new photo', url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'tripchat-' + o.code + '-i' + id , type: 'chat'}));
    try { if (_sha) { const _UP2 = require('./uploads'); _UP2.remember(_sha, o.code, 'chat', o.code, id); D.db.prepare('UPDATE trip_chat_files SET sha256=? WHERE id=?').run(_sha, fid); } } catch (e) {
    console.error('[swallow-fixed] chat.js:717 — الكتابة فشلت:', e && e.message);
}
    return send(res, 200, { ok: true, id, at, kind: 'img', sha256: _sha, img: { id: fid, url: '/api/chat/file/' + fid, orig_url: '/api/chat/file/' + fid + '?orig=1', mime: up.mime, size: up.size }, compressed: !!thumb, ocr, ocr_redacted: ocrRedacted }), true;
  }

  // POST /api/chat/<op>
  if (!p[2] && method === 'POST') {
    // UJ-CHAT-CLOSE: المحادثة بتتقفل مع النقلة — الأطراف ما بيبعتوش جديد بعد الإقفال/الإلغاء،
    //   والأوبريشن/الستاف لسه بيكتبوا (ممكن يكون فيه نزاع أو مستند مطلوب بعد الإقفال).
    if (CLOSED_STATES.indexOf(String(o.status || '')) >= 0 && ['ops', 'staff', 'sales'].indexOf(who.role) < 0) {
      try { D.audit(u.username, 'chat_send_closed_trip_denied', 'operations', o.code, { role: who.role, status: o.status }); } catch (e) { }
      throw bad('المحادثة اتقفلت مع النقلة (' + o.status + '). لو يحتاج تكلم التشغيل، استخدم مركز خدمة العملاء.');
    }
    let b = {}; try { b = (await readBody(req, 8000)) || {}; } catch (e) { throw bad('الطلب غير صالح'); }
    const raw = String(b.body || '');
    if (!raw.trim()) throw bad('اكتب رسالة الأول');
    if (raw.length > MAX_LEN) throw bad('الرسالة طويلة — الحد ' + MAX_LEN + ' حرف');
    const sc = scrub(raw);
    if (!sc.body) throw bad('الرسالة بعد الحجب فاضية — اكتب نص عادي');
    const quick = !!b.quick && (QUICK[who.role] || []).includes(sc.body) ? 1 : 0;
    const at = D.now();
    const rp = replyCheck(b.reply_to, 'op=? AND group_id=0', [String(o.code)]);
    const r = D.db.prepare('INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,created_at,reply_to) VALUES(?,?,?,?,?,?,?,?,?)').run(o.code, u.id, String(u.username || ''), who.role, sc.body, sc.redacted ? 1 : 0, quick, at, rp);
    const id = Number(r.lastInsertRowid);
    try { D.audit(u.username, 'chat_send', 'operations', o.code, { id, role: who.role, redacted: sc.redacted }); } catch (e) {}
    markRead(o.code, u.id, id);
    const ids = participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (ids.length) {
      const preview = sc.body.length > 90 ? sc.body.slice(0, 90) + '…' : sc.body;
      NT.safe(() => NT.notify(ids, { title: 'رسالة جديدة — ' + (require('./notifytext').tripLabel(o).ar || 'محادثة الرحلة'), title_en: 'New message — ' + (require('./notifytext').tripLabel(o).en || 'trip chat'), body: (LABEL[who.role] || '') + ': ' + preview, body_en: (LABEL_EN[who.role] || '') + ': ' + preview, url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'tripchat-' + o.code + '-m' + id , type: 'chat'}));
    }
    return send(res, 200, { ok: true, id, at, body: sc.body, redacted: sc.redacted, reply_to: rp, warn: sc.redacted ? 'الأرقام والروابط بتتحجب في المحادثة — الرسالة اتحفظت من غيرها.' : null }), true;
  }

  // POST /api/chat/<op>/attach { kind:'voice'|'doc'|'loc' } — صوت / مستند / موقع (والجروب بـ gid)
  if (p[2] === 'attach' && method === 'POST') {
    let b = {}; try { b = (await readBody(req, 14e6)) || {}; } catch (e) { throw bad('المرفق كبير — الحد ١٢ ميجابايت'); }
    const kind = String(b.kind || '');
    if (['voice', 'doc', 'loc'].indexOf(kind) < 0) throw bad('نوع المرفق غير معروف');
    let gid = 0, role = who.role;
    if (b.gid) {
      const g = grp(b.gid);
      if (!g) throw nf('المجموعة غير موجودة');
      if (!((String(g.op) === String(o.code)) || (String(g.op) === scopeOf(o)))) throw nf('المجموعة غير موجودة');
      if (g.kind === 'agent' && who.role === 'driver') throw forbid('السائق ليس طرفًا في قناة العميل والوكيل');
      const mr = grpMemberRole(g.id, u.id);
      if (!mr && who.role !== 'ops' && who.role !== 'staff' && who.role !== 'sales') throw forbid('ليس لديك صلاحية على هذه المجموعة');
      if (!grpOpen(g)) throw bad('اتقفلت المجموعة — انتهت النقلة، فلا رسائل جديدة');
      role = mr || who.role; gid = g.id;
    }
    const rp = replyCheck(b.reply_to, gid ? 'group_id=?' : 'op=? AND group_id=0', [gid || String(o.code)]);
    const at = D.now();
    let body = '', lat = null, lng = null, dur = 0, stored = null, mime = '', size = 0;
    if (kind === 'voice') { const v = saveVoice(b, bad); stored = v.stored; mime = v.mime; size = v.size; dur = Math.max(0, Math.min(600, Math.round(+b.dur || 0))); body = 'رسالة صوتية'; }
    else if (kind === 'doc') { const up = EX.storeUpload(String(b.name || 'document.pdf'), b.data, bad); stored = up.stored; mime = up.mime; size = up.size; body = up.name; }
    else { lat = Number(b.lat); lng = Number(b.lng); if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('الاحداثيات غير صحيحة'); body = String(b.label || 'موقع على الخريطة').slice(0, 80); }
    let id = 0, fid = 0;
    try {
      D.tx(() => {
        const ins = D.db.prepare("INSERT INTO trip_chat(op,user_id,username,role,body,redacted,quick,kind,created_at,group_id,reply_to,lat,lng,dur) VALUES(?,?,?,?,?,0,0,?,?,?,?,?,?,?)").run(o.code, u.id, String(u.username || ''), role, body, kind, at, gid, rp, lat, lng, dur);
        id = Number(ins.lastInsertRowid);
        if (stored) { const ins2 = D.db.prepare('INSERT INTO trip_chat_files(chat_id,op,stored,thumb,mime,size,created_at) VALUES(?,?,?,?,?,?,?)').run(id, o.code, stored, null, mime, size, at); fid = Number(ins2.lastInsertRowid); }
      });
    } catch (e) { try { if (stored) fs.unlinkSync(path.join(EX.FILES_DIR, path.basename(stored))); } catch (e2) {} throw e; }
    try { D.audit(u.username, 'chat_' + kind, 'operations', o.code, { id, gid, size: size }); } catch (e) {}
    if (gid) gMarkRead(grp(gid), u.id, id); else markRead(o.code, u.id, id);
    const who2 = gid ? grpMembers(gid).filter((m) => m.user_id !== u.id).map((m) => m.user_id) : participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
    if (who2.length) {
      const ttl = { voice: 'رسالة صوتية', doc: 'مستند', loc: 'موقع' }[kind];
      NT.safe(() => NT.notify(who2, { title: ttl + ' في محادثة ' + (require('./notifytext').tripLabel(o).ar || 'الرحلة'), title_en: ({ voice: 'Voice note', doc: 'Document', loc: 'Location' })[kind] + ' in trip chat ' + (require('./notifytext').tripLabel(o).en || ''), body: (LABEL[role] || '') + ': ' + ttl, body_en: (LABEL_EN[role] || '') + ': ' + ({ voice: 'voice note', doc: 'document', loc: 'location' })[kind], url: '/chat.html?op=' + encodeURIComponent(o.code) + (gid ? '&g=' + gid : ''), tag: 'tripchat-' + o.code + '-a' + id , type: 'chat'}));
    }
    return send(res, 200, { ok: true, id, at, kind, body, dur, lat, lng, reply_to: rp, file: fid ? { id: fid, url: '/api/chat/file/' + fid, orig_url: '/api/chat/file/' + fid + '?orig=1', mime: mime, size: size } : null }), true;
  }

  // ================= WB-04: مكالمة صوتية جوه محادثة الرحلة =================
  //   POST /api/chat/<op>/call                { to?, gid? }      → يبدأ رنة، وبيرجّع بيانات STUN/TURN
  //   POST /api/chat/<op>/call/<id>           { action }         → accept | decline | end
  //   POST /api/chat/<op>/call/<id>/signal    { kind, payload }  → offer | answer | ice
  //   GET  /api/chat/<op>/call/<id>?since=     → حالة المكالمة + الإشارات الجديدة (polling)
  //   القواعد: بعد قبول الطلب بس · طرف واحد بس بيبدأ رنة في نفس الوقت · الإشارات للأطراف بس.
  if (p[2] === 'call') {
    if (!AP.isApproved(o)) throw bad('المكالمة بتفتح بعد قبول الطلب فقط');
    const callOf = (id) => { const c = D.db.prepare('SELECT * FROM trip_calls WHERE id=? AND op=?').get(+id, o.code); if (!c) throw nf('المكالمة غير موجودة'); return c; };
    const partyTo = (uid) => participants(o).some((x) => x.id === Number(uid));
    const live = () => D.db.prepare("SELECT * FROM trip_calls WHERE op=? AND state IN ('ringing','accepted') ORDER BY id DESC LIMIT 1").get(o.code) || null;
    if (!p[3] && method === 'POST') {
      const b = await readBody(req);
      const cur = live(); if (cur) throw bad('فيه مكالمة شغالة على الرحلة دي — اقفلها الأول');
      const to = b.to == null ? null : Number(b.to);
      if (to && !partyTo(to)) throw bad('اللي بترن عليه مش طرف في الرحلة دي');
      if (!to && !b.gid) throw bad('حدد مين بترن عليه');
      if (to && to === u.id) throw bad('مش ممكن ترن على نفسك');
      const at = D.now();
      const ins = D.db.prepare('INSERT INTO trip_calls(op,gid,from_user,from_role,to_user,state,created_at) VALUES(?,?,?,?,?,?,?)').run(o.code, Number(b.gid || 0), u.id, who.role, to, 'ringing', at);
      const id = Number(ins.lastInsertRowid);
      const targets = to ? [to] : participants(o).filter((x) => x.id !== u.id).map((x) => x.id);
      if (targets.length) NT.safe(() => NT.notify(targets, { title: 'مكالمة صوتية في محادثة ' + (require('./notifytext').tripLabel(o).ar || 'الرحلة'), title_en: 'Voice call in trip chat', body: (LABEL[who.role] || '') + ' بيرن عليك في محادثة الرحلة.', body_en: 'Incoming voice call in the trip chat.', url: '/chat.html?op=' + encodeURIComponent(o.code) + '&call=' + id, tag: 'call-' + id, type: 'trip', kind: 'call', ref_type: 'operations', ref_code: o.code }));
      let ice = null; try { ice = require('./iceservers').credentials(u.id); } catch (e) { ice = null; }
      return send(res, 200, { ok: true, id, state: 'ringing', at, to: to || null, ice: ice ? { ttl: ice.ttl, iceServers: ice.iceServers } : null }), true;
    }
    if (p[3] && p[4] === 'signal' && method === 'POST') {
      const c = callOf(p[3]);
      if (c.from_user !== u.id && c.to_user !== u.id) throw forbid('الإشارات لأطراف المكالمة بس');
      if (c.state === 'ended' || c.state === 'declined') throw bad('المكالمة اتقفلت');
      const b = await readBody(req);
      const kind = String(b.kind || '');
      if (['offer', 'answer', 'ice'].indexOf(kind) < 0) throw bad('نوع إشارة غير معروف');
      const payload = JSON.stringify(b.payload == null ? null : b.payload);
      if (payload.length > 60000) throw bad('بيانات الإشارة كبيرة');
      const ins2 = D.db.prepare('INSERT INTO trip_call_signals(call_id,from_user,kind,payload,created_at) VALUES(?,?,?,?,?)').run(c.id, u.id, kind, payload, D.now());
      return send(res, 200, { ok: true, id: Number(ins2.lastInsertRowid) }), true;
    }
    if (p[3] && !p[4] && method === 'GET') {
      const c = callOf(p[3]);
      if (c.from_user !== u.id && c.to_user !== u.id) throw forbid('المكالمة لأطرافها بس');
      const since = Number(url.searchParams.get('since') || 0) || 0;
      const sig = D.db.prepare('SELECT id,from_user,kind,payload,created_at FROM trip_call_signals WHERE call_id=? AND id>? ORDER BY id').all(c.id, since).map((x) => ({ id: x.id, from: x.from_user, kind: x.kind, payload: (() => { try { return JSON.parse(x.payload); } catch (e) { return null; } })(), at: x.created_at }));
      return send(res, 200, { id: c.id, state: c.state, from: c.from_user, to: c.to_user, at: c.created_at, answered_at: c.answered_at, ended_at: c.ended_at, signals: sig }), true;
    }
    if (p[3] && !p[4] && method === 'POST') {
      const c = callOf(p[3]);
      const b = await readBody(req);
      const action = String(b.action || '');
      if (c.from_user !== u.id && c.to_user !== u.id) throw forbid('المكالمة لأطرافها بس');
      const now2 = D.now();
      if (action === 'accept') {
        if (c.to_user !== u.id) throw forbid('الرد على المكالمة للطرف اللي بترن عليه بس');
        if (c.state !== 'ringing') throw bad('المكالمة مش بترن');
        D.db.prepare("UPDATE trip_calls SET state='accepted', answered_at=? WHERE id=?").run(now2, c.id);
        return send(res, 200, { ok: true, state: 'accepted', at: now2 }), true;
      }
      if (action === 'decline' || action === 'end') {
        if (action === 'decline' && c.to_user !== u.id) throw forbid('الرفض للطرف اللي بترن عليه بس');
        D.db.prepare('UPDATE trip_calls SET state=?, ended_at=?, ended_by=? WHERE id=?').run(action === 'decline' ? 'declined' : 'ended', now2, u.id, c.id);
        const other = c.from_user === u.id ? c.to_user : c.from_user;
        if (other) NT.safe(() => NT.notify([other], { title: action === 'decline' ? 'المكالمة اترفضت' : 'المكالمة اتقفلت', body: 'مكالمة الرحلة ' + o.code + '.', url: '/chat.html?op=' + encodeURIComponent(o.code), tag: 'call-' + c.id + '-' + action, type: 'trip', kind: 'call', ref_type: 'operations', ref_code: o.code }));
        return send(res, 200, { ok: true, state: action === 'decline' ? 'declined' : 'ended', at: now2 }), true;
      }
      throw bad('إجراء غير معروف');
    }
    throw nf('المسار غير موجود');
  }
  throw nf('المسار غير موجود');
}

// مهمة يومية: تنظيف الملفات اليتيمة مرة كل ٢٤ ساعة (بيسجل العدد في التدقيق).
let _orphanTimer = null;
function startOrphanTimer() {
  if (_orphanTimer) return _orphanTimer;
  _orphanTimer = setInterval(() => { try { const r = cleanupOrphans(false); if (r && r.deleted) { try { console.error('chat orphans cleaned: ' + r.deleted); } catch (e) { } } } catch (e) { try { console.error('chat orphans:', e && e.message); } catch (x) { } } }, 24 * 3600 * 1000);
  if (_orphanTimer.unref) _orphanTimer.unref();
  return _orphanTimer;
}
try { startOrphanTimer(); } catch (e) { }
// UJ-CHAT-ORPHANS: تنظيف الملفات اليتيمة — ملف على القرص مالوش صف في trip_chat_files
//   (بقايا محاولة رفع فاشلة). ما بنلمسش أي ملف متسجل (دليل النزاعات)، ولا أي ملف
//   عمره أقل من ٢٤ ساعة (ممكن يكون بيتكتب دلوقتي). dry=true بيعرض من غير ما يمسح.
function cleanupOrphans(dry) {
  ensure();
  const known = new Set();
  try { for (const r of D.db.prepare('SELECT stored, thumb FROM trip_chat_files').all()) { if (r.stored) known.add(path.basename(String(r.stored))); if (r.thumb) known.add(path.basename(String(r.thumb))); } } catch (e) { }
  const out = { scanned: 0, orphans: [], deleted: 0 };
  let files = [];
  try { files = fs.readdirSync(EX.FILES_DIR); } catch (e) { return out; }
  const cut = Date.now() - 24 * 3600e3;
  for (const f of files) {
    out.scanned++;
    if (known.has(f)) continue;
    const full = path.join(EX.FILES_DIR, f);
    let st = null; try { st = fs.statSync(full); } catch (e) { continue; }
    if (!st.isFile() || st.mtimeMs > cut) continue;
    out.orphans.push(f);
    if (!dry) { try { fs.unlinkSync(full); out.deleted++; } catch (e) { } }
  }
  if (!dry && out.deleted) { try { D.audit('system', 'chat_orphans_deleted', 'trip_chat_files', String(out.deleted), { deleted: out.deleted, scanned: out.scanned }); } catch (e) { } }
  return out;
}
module.exports = { opCard, route, scrub, ensure, cleanupOrphans, startOrphanTimer, whoami, access, participants, sys, ensureChannels, gList, CHANNELS };   // ensureChannels/gList/CHANNELS للاختبار: محادثة واحدة لكل رحلة (UJ-CHAT-ONE)
