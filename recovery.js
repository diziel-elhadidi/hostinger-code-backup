'use strict';
// ============================================================================
// أكواد استرجاع لمرة واحدة — قرار محمد عبر Main 2026-12-11
//   البديل الآمن لأكواد الطوارئ القديمة (sha256 بدون ملح في users.totp_recovery، ٨ أكواد).
//   القواعد: ١٠ أكواد · scrypt بملح لكل كود · استخدام واحد · السجل يبقى (used_at) · توليد جديد يلغي غير المستخدم
//           توليد بإعادة تأكيد ٢FA في نفس اللحظة · تنزيل كملف · ٣ محاولات غلط = قفل ١٥ دقيقة · كل استخدام في التدقيق بالـIP
//   المسارات:
//     GET  /api/recovery/status     حالة الأكواد (المتاح/المستخدم/القفل)
//     POST /api/recovery/generate   { code } — كود التطبيق الحالي؛ بيرجّع ملف نصي فيه الأكواد (مرة واحدة بس)
//      POST /api/recovery/verify     { code } — فحص كود استرجاع (نفس المسار الذي يستخدمه الدخول)
//   وبتُستدعى من مسار الدخول مباشرة: require('./recovery').verify(u.id, b.code, ip)
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');

const N_CODES = 10, MAX_FAIL = 3, LOCK_MIN = 15, LEGACY_DAYS = 90;   // 2026-12-22: الأكواد القديمة بتنتهي ٩٠ يوم من أول تشغيل للإصدار ده
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير 0/O/1/I لسهولة القراءة من ورقة
const SCRYPT = { N: 8192, r: 8, p: 1 };             // كود عشوائي ٥٠ بت، فلا يحتاج تكلفة عالية

D.db.exec('CREATE TABLE IF NOT EXISTS user_recovery_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL, batch TEXT NOT NULL, created_at TEXT NOT NULL, used_at TEXT, used_ip TEXT)');
D.db.exec('CREATE INDEX IF NOT EXISTS urc_user ON user_recovery_codes(user_id, used_at)');
D.db.exec('CREATE TABLE IF NOT EXISTS recovery_locks (user_id INTEGER PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, lock_until INTEGER, last_at TEXT)');

const norm = (c) => String(c == null ? '' : c).replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const fmt = (s) => s.slice(0, 5) + '-' + s.slice(5);
const hashOf = (code, salt) => crypto.scryptSync(norm(code), salt, 32, SCRYPT).toString('hex');
const who = (userId) => { try { const r = D.db.prepare('SELECT username FROM users WHERE id=?').get(userId); return r ? r.username : String(userId); } catch (e) { return String(userId); } };
const unused = (userId) => { try { return D.db.prepare('SELECT count(*) c FROM user_recovery_codes WHERE user_id=? AND used_at IS NULL').get(userId).c; } catch (e) { return 0; } };
const usedCount = (userId) => { try { return D.db.prepare('SELECT count(*) c FROM user_recovery_codes WHERE user_id=? AND used_at IS NOT NULL').get(userId).c; } catch (e) { return 0; } };
function lockInfo(userId) {
  try { const r = D.db.prepare('SELECT fails, lock_until FROM recovery_locks WHERE user_id=?').get(userId); return { fails: r ? r.fails : 0, lock_until: r && r.lock_until ? r.lock_until : null }; }
  catch (e) { return { fails: 0, lock_until: null }; }
}
function setLock(userId, fails, lockUntil) {
  try { D.db.prepare('INSERT INTO recovery_locks(user_id,fails,lock_until,last_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET fails=excluded.fails, lock_until=excluded.lock_until, last_at=excluded.last_at').run(userId, fails, lockUntil || null, D.now()); } catch (e) {
    console.error('[swallow-fixed] recovery.js:35 — الكتابة فشلت:', e && e.message);
}
}

// توليد مجموعة جديدة: بيلغي غير المستخدم، ويسيب سجل المستخدم
function generate(userId, ip) {
  const batch = crypto.randomBytes(6).toString('hex'), at = D.now();
  const codes = Array.from({ length: N_CODES }, () => fmt(Array.from(crypto.randomBytes(10)).map((b) => ALPHA[b % ALPHA.length]).join('')));
  D.db.prepare('DELETE FROM user_recovery_codes WHERE user_id=? AND used_at IS NULL').run(userId);
  const ins = D.db.prepare('INSERT INTO user_recovery_codes(user_id,hash,salt,batch,created_at) VALUES(?,?,?,?,?)');
  for (const c of codes) { const salt = crypto.randomBytes(16).toString('hex'); ins.run(userId, hashOf(c, salt), salt, batch, at); }
  setLock(userId, 0, null);
  try { D.audit(who(userId), 'recovery_codes_generated', 'users', who(userId), { count: N_CODES, batch: batch, ip: String(ip || '').slice(0, 45) }); } catch (e) {}
  return codes;
}

// ---- الأكواد القديمة: قراءة/فحص/مسح ----
// تاريخ الانتهاء بيتثبت مرة واحدة أول ما الإصدار ده يشتغل (settings.recovery_legacy_deadline) — بعده القديم مرفوض وبيتطلب توليد جديد.
function legacyDeadline() {
  try { const S = D.getSettings(); let d = S.recovery_legacy_deadline; if (!d) { d = new Date(Date.now() + LEGACY_DAYS * 864e5).toISOString(); try { D.setSetting('recovery_legacy_deadline', d); } catch (e) {} } return d; } catch (e) { return null; }
}
function legacyExpired() { const d = legacyDeadline(); return !!(d && Date.parse(d) <= Date.now()); }
function legacyList(userId) { try { const row = D.db.prepare('SELECT totp_recovery FROM users WHERE id=?').get(userId); const arr = JSON.parse((row && row.totp_recovery) || '[]'); return Array.isArray(arr) ? arr : []; } catch (e) { return []; } }
function legacyCount(userId) { return legacyList(userId).length; }
function legacyHit(userId, cand) {
  if (legacyExpired()) return null;   // 2026-12-22: القديم ميعيشش للأبد
  const list = legacyList(userId);
  if (!cand || cand.length !== 10 || !list.length) return null;
  const want = crypto.createHash('sha256').update(String(cand)).digest('hex');   // نفس صيغة totp.hashCode (نفس التطبيع)
  const a = Buffer.from(want);
  let hit = null;
  for (const h of list) { const b = Buffer.from(String(h)); if (b.length === a.length && crypto.timingSafeEqual(a, b)) { hit = h; break; } }   // مقارنة ثابتة الزمن
  return hit ? { hash: hit, left: Math.max(0, list.length - 1) } : null;
}
function dropLegacy(userId, hash) {
  const list = legacyList(userId).filter((h) => String(h) !== String(hash));
  try { D.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(list.length ? JSON.stringify(list) : null, userId); } catch (e) {
    console.error('[swallow-fixed] recovery.js:70 — الكتابة فشلت:', e && e.message);
}
  return list.length;
}

// فحص كود: نجاح = تعليم used_at (الصف يبقى) + تصفير المحاولات؛ فشل = عدّاد، و٣ أخطاء = قفل مؤقت
function verify(userId, code, ip) {
  const L = lockInfo(userId);
  if (L.lock_until && L.lock_until > Date.now()) return { ok: false, locked: true, until: L.lock_until, remaining: unused(userId) };
  const cand = norm(code);
  const rows = cand.length === 10 ? D.db.prepare('SELECT id,hash,salt FROM user_recovery_codes WHERE user_id=? AND used_at IS NULL').all(userId) : [];
  let hit = null;
  for (const r of rows) {
    const a = Buffer.from(hashOf(cand, r.salt)), b = Buffer.from(r.hash);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) { hit = r; break; }
  }
  // 2026-12-22 (أمر main): الأكواد القديمة (sha256 بدون ملح في users.totp_recovery) — تفضل مقبولة من نفس
  // المسار المقفول لحد ما تتستخدم مرة واحدة، وبعدها تتشال من الصف. أي فشل بيتحسب في نفس العدّاد (مفيش مسارين بقفلين).
  if (!hit) { const lg = legacyHit(userId, cand); if (lg) { dropLegacy(userId, lg.hash); setLock(userId, 0, null);
    const left = unused(userId);
    try { D.audit(who(userId), 'recovery_legacy_used', 'users', who(userId), { remaining_legacy: lg.left, remaining: left }); } catch (e) {}
    return { ok: true, remaining: left, legacy: true }; } }
  if (!hit) {
    const fails = (L.fails || 0) + 1, lock = fails >= MAX_FAIL ? Date.now() + LOCK_MIN * 60000 : null;
    setLock(userId, lock ? 0 : fails, lock);
    try { D.audit(who(userId), lock ? 'recovery_code_lock' : 'recovery_code_fail', 'users', who(userId), { fails: fails, locked_min: lock ? LOCK_MIN : 0, ip: String(ip || '').slice(0, 45) }); } catch (e) {}
    return { ok: false, locked: !!lock, until: lock, fails: fails, remaining: unused(userId) };
  }
  D.db.prepare('UPDATE user_recovery_codes SET used_at=?, used_ip=? WHERE id=?').run(D.now(), String(ip || '').slice(0, 45), hit.id);
  setLock(userId, 0, null);
  const left = unused(userId);
  try { D.audit(who(userId), 'recovery_code_used', 'users', who(userId), { remaining: left, ip: String(ip || '').slice(0, 45) }); } catch (e) {}
  return { ok: true, remaining: left };
}

function status(userId) { const L = lockInfo(userId); return { unused: unused(userId), used: usedCount(userId), legacy_unused: legacyCount(userId), legacy_deadline: legacyDeadline(), legacy_expired: legacyExpired(), locked_until: L.lock_until && L.lock_until > Date.now() ? L.lock_until : null, fails: L.fails || 0 }; }

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf, ip } = ctx;
  if (p[0] !== 'recovery' || !u) return false;
  if (method === 'GET' && p[1] === 'status') return send(res, 200, status(u.id)), true;
  if (method === 'POST' && p[1] === 'generate') {
    if (!u.totp_enabled || !u.totp_secret) throw bad('فعّل التحقق بخطوتين الأول، وبعدها تولّد أكواد الاسترجاع');
    const b = (await readBody(req)) || {};
    const T = require('./totp');
    const step = T.verify(u.totp_secret, String(b.code || ''), u.totp_last);
    if (step === null) { try { D.audit(u.username, 'recovery_gen_badcode', 'users', u.username, { ip: String(ip || '').slice(0, 45) }); } catch (e) {} throw bad('كود التطبيق غلط. اكتب الكود الحالي من تطبيق الأكواد.'); }
    D.db.prepare('UPDATE users SET totp_last=? WHERE id=?').run(step, u.id);   // نفس حماية extras.check2fa: لا إعادة استخدام لنفس الكود
    const codes = generate(u.id, ip);
    const txt = ['أكواد استرجاع ديزل — ' + (u.name || u.username), 'اتولدت في: ' + D.now(), '', ...codes, '',
      'كل كود بيشتغل مرة واحدة بس. احتفظ بالملف في مكان آمن ومتقسمهوش.', 'لو استخدمت كود، ولّد مجموعة جديدة بعد الدخول.'].join('\r\n');
    return send(res, 200, txt, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="diziel-recovery-codes.txt"', 'Cache-Control': 'no-store' }), true;
  }
  if (method === 'POST' && p[1] === 'verify') { const b = (await readBody(req)) || {}; return send(res, 200, verify(u.id, b.code, ip)), true; }
  return false;
}

module.exports = { generate, verify, status, route, legacyCount, legacyList, legacyDeadline, legacyExpired, N_CODES, MAX_FAIL, LOCK_MIN, LEGACY_DAYS };
