'use strict';
/* ==========================================================================
   secrets.js — خزنة أسرار النظام
   القرار: كل سر يتصنّف (عام / داخلي / سري)، ويتخزن مشفّر AES-256-GCM بمفتاح
   من البيئة (DIZIEL_SECRET_KEY)، وما يتعرضش في أي رد API، وكل قراءة تتسجل.
   - القراءة القديمة (نص عادي) لسه شغالة: النظام مايقفش لو المفتاح لسه ما اتحطش.
   - التشفير بيتم بـ migrate() بعد ما المفتاح يتضبط في البيئة.
   ========================================================================== */
const crypto = require('node:crypto');
const D = require('./db');

const PREFIX = 'enc:v1:';
const SECRET_KEY_RE = /(key|secret|token|pass|smtp|private|vapid|webhook)/i;
// تصنيف الأسرار المعروفة (غير الموجود هنا يُسجَّل «سري» افتراضيًا حتى يُصنَّف)
const CLASS = {
  aihq_hb_token: 'سري',
  ETA_CLIENT_SECRET: 'سري',
  ETA_CLIENT_ID: 'داخلي',
  google_client_id: 'عام',
  installments_providers: 'داخلي'
};

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS secrets_registry(name TEXT PRIMARY KEY, kind TEXT, present INTEGER DEFAULT 0, where_stored TEXT, last_used_by TEXT, last_used_at TEXT, note TEXT, updated_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS secret_access_log(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, by TEXT, at TEXT, action TEXT, note TEXT)`);
  for (const [c, t] of [['cls', "TEXT DEFAULT 'سري'"], ['enc', 'INTEGER DEFAULT 0'],
    ['category', 'TEXT'], ['status', "TEXT DEFAULT 'شغال'"], ['created_at', 'TEXT']])
    if (!D.db.prepare('PRAGMA table_info(secrets_registry)').all().some(x => x.name === c)) D.db.exec(`ALTER TABLE secrets_registry ADD COLUMN ${c} ${t}`);
}
ensure();
try { hydrate(); } catch (e) {}

const keyReady = () => !!String(process.env.DIZIEL_SECRET_KEY || '').trim();
function salt() {
  const r = D.db.prepare("SELECT v FROM settings WHERE k='secrets_salt'").get();
  if (r) { try { const s = Buffer.from(JSON.parse(r.v), 'hex'); if (s.length === 16) return s; } catch (e) {} }
  const s = crypto.randomBytes(16);
  D.db.prepare("INSERT INTO settings(k,v) VALUES('secrets_salt',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(s.toString('hex')));
  try { D.bump(); } catch (e) { /* الكاش مايوقفش الكتابة */ }   // SETTINGS-RAW-WRITES-11 (١ يناير ٢٠٢٧): كتابة خام لازم تلغي كاش الإعدادات، وإلا القيمة تفضل مخفية عن كل الشاشات
  return s;
}
function key() {
  if (!keyReady()) return null;
  return crypto.scryptSync(String(process.env.DIZIEL_SECRET_KEY).trim(), salt(), 32, { N: 1 << 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}
function encryptText(value) {
  const k = key(); if (!k) throw new Error('مفتاح تشفير الأسرار غير مضبوط (DIZIEL_SECRET_KEY)');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const ct = Buffer.concat([c.update(String(value), 'utf8'), c.final()]);
  return PREFIX + [iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}
function decryptText(stored) {
  const s = String(stored == null ? '' : stored);
  if (!s.startsWith(PREFIX)) return s;                       // نص قديم غير مشفّر
  const k = key(); if (!k) throw new Error('المفتاح غير موجود، لا يمكن فك التشفير');
  const parts = s.slice(PREFIX.length).split(':');
  const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(parts[0], 'base64'));
  d.setAuthTag(Buffer.from(parts[1], 'base64'));
  return Buffer.concat([d.update(Buffer.from(parts[2], 'base64')), d.final()]).toString('utf8');
}
const isEnc = (stored) => String(stored == null ? '' : stored).startsWith(PREFIX);

function logIt(name, action, by, note) {
  try {
    const who = String(by || 'system').slice(0, 60);
    if (action === 'read') {                                  // مانكتبش سطر لكل نبضة: سطر كل ١٠ دقايق لكل سر/مستخدم
      const last = D.db.prepare("SELECT at FROM secret_access_log WHERE name=? AND by=? AND action='read' ORDER BY id DESC LIMIT 1").get(name, who);
      if (last && Date.now() - Date.parse(last.at) < 10 * 60 * 1000) { touch(name, who); return; }
    }
    D.db.prepare('INSERT INTO secret_access_log(name,by,at,action,note) VALUES(?,?,?,?,?)').run(name, who, new Date().toISOString(), String(action || 'read'), String(note || '').slice(0, 200) || null);
    touch(name, who);
  } catch (e) { /* السجل مايوقفش الشغل */ }
}
function touch(name, who) {
  try { D.db.prepare('UPDATE secrets_registry SET last_used_by=?, last_used_at=? WHERE name=?').run(who, new Date().toISOString(), name); } catch (e) {}
}
function register(name, extra) {
  const cls = (extra && extra.cls) || CLASS[name] || 'سري';
  const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(name);
  let present = 0, enc = 0;
  if (r) { let raw; try { raw = JSON.parse(r.v); } catch (e) { raw = r.v; } present = String(raw || '').length ? 1 : 0; enc = isEnc(raw) ? 1 : 0; }
  D.db.prepare(`INSERT INTO secrets_registry(name,kind,present,where_stored,note,updated_at,cls,enc) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(name) DO UPDATE SET present=excluded.present, enc=excluded.enc, updated_at=excluded.updated_at, cls=COALESCE(NULLIF(secrets_registry.cls,''), excluded.cls)`)
    .run(name, (extra && extra.kind) || 'settings', present, 'settings.' + name, (extra && extra.note) || null, new Date().toISOString(), cls, enc);
  // التصنيف والحالة (أمر main 2026-12-20): لو اتحددوا، يتكتبوا مع التسجيل
  if (extra && (extra.category !== undefined || extra.status !== undefined || extra.created_at !== undefined)) {
    setMeta(name, { category: extra.category, status: extra.status, created_at: extra.created_at });
  }
  return { name, present, enc, cls };
}

// قراءة سر: بترجع القيمة للمستخدم الداخلي بس، وبتتسجل
function get(name, opts) {
  const o = opts || {};
  const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(name);
  if (!r) { logIt(name, 'read_missing', o.actor, o.why); return null; }
  let raw; try { raw = JSON.parse(r.v); } catch (e) { raw = r.v; }
  try {
    const v = decryptText(raw);
    logIt(name, 'read', o.actor, o.why);
    return v;
  } catch (e) {
    logIt(name, 'read_fail', o.actor, 'decrypt failed');
    return null;                                             // ما نكسرش النبض لو المفتاح غلط/ناقص
  }
}
// كتابة سر: بتشفّر لو المفتاح موجود، وإلا بتخزن نص عادي وبتسجل إنه غير مشفّر
function set(name, value, opts) {
  const o = opts || {};
  const v = String(value == null ? '' : value);
  if (keyReady()) { D.setSetting(name, encryptText(v)); logIt(name, 'write', o.actor, o.why); }
  else { D.setSetting(name, v); logIt(name, 'write_plain', o.actor, 'no key: stored unencrypted'); }
  register(name, o);
  return { ok: true, enc: keyReady() };
}
// تشفير الأسرار التي لا تزال نصًا عاديًا + تسجيل كل أسرار الإعدادات
function migrate(actor) {
  if (!keyReady()) return { ok: false, error: 'مفتاح التشفير غير مضبوط: اضبط DIZIEL_SECRET_KEY الأول', migrated: 0 };
  const rows = D.db.prepare('SELECT k,v FROM settings').all();
  const done = [], skipped = [];
  for (const r of rows) {
    if (!SECRET_KEY_RE.test(r.k)) continue;
    let raw; try { raw = JSON.parse(r.v); } catch (e) { raw = r.v; }
    if (!String(raw || '').length) { register(r.k, { note: 'فاضي' }); skipped.push(r.k); continue; }
    if (isEnc(raw)) { register(r.k); skipped.push(r.k); continue; }
    D.setSetting(r.k, encryptText(String(raw)));
    logIt(r.k, 'migrate', actor, 'encrypted at rest');
    register(r.k);
    done.push(r.k);
  }
  return { ok: true, migrated: done.length, names: done, already: skipped.length };
}
// تصنيف الأسرار (أمر main 2026-12-20): أربع قوايم بس — مفيش قيمة خامسة
const CATEGORIES = ['api', 'key', 'password', 'token'];
const CAT_LABEL = { api: 'واجهات API', key: 'المفاتيح', password: 'كلمات السر', token: 'التوكنز' };
const STATUSES = ['شغال', 'متوقف', 'محتاج تدوير'];

function status() {
  const rows = D.db.prepare('SELECT name,cls,category,status,created_at,present,enc,where_stored,last_used_by,last_used_at,note,updated_at FROM secrets_registry ORDER BY CASE cls WHEN \'سري\' THEN 0 WHEN \'داخلي\' THEN 1 ELSE 2 END, name').all();
  const byCategory = {};
  for (const c of CATEGORIES) byCategory[c] = rows.filter((r) => r.category === c);
  return {
    rows, categories: CATEGORIES, cat_label: CAT_LABEL, statuses: STATUSES, by_category: byCategory,
    uncategorised: rows.filter((r) => !r.category || CATEGORIES.indexOf(r.category) < 0).map((r) => r.name),
    unclassified: rows.filter(r => !r.cls || !String(r.cls).trim()).map(r => r.name),
    plain: rows.filter(r => r.present && !r.enc).map(r => r.name)
  };
}

// تصنيف/حالة سر موجود — بيرجع الصف بعد التحديث، وبيرفض تصنيف برّه الأربعة
function setMeta(name, meta) {
  const m = meta || {};
  const row = D.db.prepare('SELECT name,category,status,created_at FROM secrets_registry WHERE name=?').get(String(name || ''));
  if (!row) { const e = new Error('سر غير مسجل: ' + name); e.code = 'NO_SECRET'; throw e; }
  const cat = m.category === undefined ? row.category : m.category;
  if (cat != null && CATEGORIES.indexOf(cat) < 0) { const e = new Error('تصنيف غير معروف: ' + cat); e.code = 'BAD_CATEGORY'; throw e; }
  const st = m.status === undefined ? row.status : m.status;
  if (st != null && STATUSES.indexOf(st) < 0) { const e = new Error('حالة غير معروفة: ' + st); e.code = 'BAD_STATUS'; throw e; }
  const created = m.created_at === undefined ? row.created_at : m.created_at;
  D.db.prepare('UPDATE secrets_registry SET category=?, status=?, created_at=?, updated_at=? WHERE name=?')
    .run(cat || null, st || 'شغال', created || null, new Date().toISOString(), row.name);
  return D.db.prepare('SELECT name,category,status,created_at FROM secrets_registry WHERE name=?').get(row.name);
}
const known = (name) => !!D.db.prepare('SELECT 1 FROM secrets_registry WHERE name=?').get(String(name || ''));
const logRows = (n) => D.db.prepare('SELECT id,name,by,at,action,note FROM secret_access_log ORDER BY id DESC LIMIT ?').all(Math.min(+n || 100, 500));

// تحميل أسرار الخزنة على process.env وقت الإقلاع: الخزنة هي المصدر، والبيئة شبكة أمان.
// إن فشل فك التشفير (مفتاح ناقص/خطأ) لا نلمس قيمة البيئة، وget() نفسها تسجل read_fail.
function hydrate() {
  const out = { ok: false, loaded: 0, skipped: 0 };
  if (!keyReady()) { out.reason = "no_key"; return out; }
  let n = 0, sk = 0;
  for (const r of D.db.prepare("SELECT name FROM secrets_registry").all()) {
    let v = null;
    try { v = get(r.name, { actor: "system", why: "hydrate at boot" }); } catch (e) { v = null; }
    if (v == null || !String(v).length) { sk++; continue; }
    process.env[r.name] = String(v); n++;
  }
  out.ok = true; out.loaded = n; out.skipped = sk; return out;
}

module.exports = { CATEGORIES, CAT_LABEL, STATUSES, setMeta, get, set, migrate, status, known, register, keyReady, hydrate, log: logRows, isEnc, encryptText, decryptText, ensure };
