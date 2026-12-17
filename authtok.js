// 2026-12-13: refresh token — عقد v1.4 §16. توكن وصول قصير (30 دقيقة) + توكن تحديث طويل (60 يوم) مع rotation.
// التوكنات بتتخزن هاش بس (sha256) — القيمة الخام مش بتتكتب في أي مكان.
const crypto = require('crypto');
const D = require('./db');
const H = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const iso = (ms) => new Date(ms).toISOString();
const ACCESS_MIN = 30, REFRESH_DAYS = 60;
const rnd = (n) => crypto.randomBytes(n).toString('hex');

// 2026-12-16: الأعمدة اللي الكود بيكتب فيها. الجدول على برود اتخلق بنسخة قديمة
// (created_at بدل created، ومن غير replaced_by/last_used)، و`CREATE TABLE IF NOT
// EXISTS` مش بتعدّل جدول موجود — فالتوكن كان بيفشل في الصمت والجدول فضل فاضي.
// الاسم الموحّد `created_at`: ده اسم العمود الموجود فعلًا، وهو المتّبع في ١٨٣ جدول
// في القاعدة (فيه جدول واحد بس اسمه created).
const COLUMNS = [['created_at', 'TEXT'], ['replaced_by', 'TEXT'], ['last_used', 'TEXT']];
function ensure(db) {
  const d = db || D.db;
  d.exec("CREATE TABLE IF NOT EXISTS auth_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT UNIQUE, kind TEXT, expires TEXT, revoked_at TEXT, replaced_by TEXT, device TEXT, created_at TEXT, last_used TEXT)");
  try {
    const have = new Set(d.prepare('PRAGMA table_info(auth_tokens)').all().map((r) => String(r.name)));
    for (const [name, type] of COLUMNS) if (!have.has(name)) d.exec('ALTER TABLE auth_tokens ADD COLUMN ' + name + ' ' + type);
  } catch (e) { /* الجدول لسه بيتعمل في نفس اللحظة — المحاولة الجاية تكمل */ }
  d.exec("CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens(user_id, kind)");
}
// توكن وصول = صف جلسة عادي في sessions، فكل مسارات getUser بتشتغل بيه زي الكوكي بالحرف
function accessToken(userId, device) {
  const tok = rnd(32), exp = iso(Date.now() + ACCESS_MIN * 60000), now = iso(Date.now());
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created,last_seen,demo) VALUES(?,?,?,?,?,0)').run(tok, userId, exp, now, now);
  return { token: tok, expires: exp };
}
function mintRefresh(userId, device) {
  ensure();
  const tok = rnd(48), exp = iso(Date.now() + REFRESH_DAYS * 864e5);
  D.db.prepare('INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created_at) VALUES(?,?,?,?,?,?)').run(userId, H(tok), 'refresh', exp, String(device || '').slice(0, 64), iso(Date.now()));
  return tok;
}
// التبديل: القديم يتلغى ويكتبله replaced_by، والجديد يتولد. مفيش BEGIN (node:sqlite ما بيدعمش تداخل) — الترتيب آمن لو حصل فشل نص الطريق
function rotate(token, device) {
  ensure();
  const t = String(token || '').trim(); if (!t) return { err: 'missing' };
  const row = D.db.prepare("SELECT * FROM auth_tokens WHERE hash=? AND kind='refresh'").get(H(t));
  if (!row) return { err: 'invalid' };
  if (row.revoked_at) return { err: 'revoked', user_id: row.user_id };
  if (!(Date.parse(row.expires) > Date.now())) return { err: 'expired', user_id: row.user_id };
  // 2026-12-17 (بند 479): الحساب المعطّل أو المحذوف مش بيعمل جلسة جديدة — حتى لو توكن التحديث نفسه لسه صالح.
  // قبل كده: تعطيل الحساب كان بيمسح sessions بس، وتوكن التحديث يفضل شغال ويطلّع access token جديد.
  try { const u = D.db.prepare('SELECT active FROM users WHERE id=?').get(row.user_id);
    if (!u || !u.active) { revokeAll(row.user_id); return { err: 'inactive', user_id: row.user_id }; } } catch (e) {}
  const nw = rnd(48), exp = iso(Date.now() + REFRESH_DAYS * 864e5), now = iso(Date.now());
  const ins = D.db.prepare('INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created_at) VALUES(?,?,?,?,?,?)').run(row.user_id, H(nw), 'refresh', exp, String(device || row.device || '').slice(0, 64), now);
  D.db.prepare('UPDATE auth_tokens SET revoked_at=?, replaced_by=?, last_used=? WHERE id=?').run(now, String(ins.lastInsertRowid), now, row.id);
  const acc = accessToken(row.user_id, device);
  return { user_id: row.user_id, refresh_token: nw, access_token: acc.token, access_expires: acc.expires };
}
// بند 479 (2026-12-17): أي مسار بيسدّ جلسات حساب لازم يلغي توكنات التحديث معاها في نفس اللحظة.
function endSessions(userId) {
  const r = D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
  revokeAll(userId);
  return r;
}
// بند 479 (2026-12-18): مسح كل ما يخصّ حساب بينتهي — الحذف أو التعطيل بس.
// الجلسات + توكنات التحديث + اعتماد الأجهزة + «تذكر الجهاز» + البصمة + كود الإيميل + سجل جلسات السواق.
// مش جزء من endSessions عن قصد: إعادة تعيين كلمة سر مش لازم تمسح أجهزة المالك، وdrv_sessions تاريخ تتبّع مش توكن.
function purgeUser(userId) {
  const r = endSessions(userId);
  for (const t of ['trusted_devices', 'registered_devices', 'webauthn_creds', 'login_otp', 'drv_sessions']) {
    try { D.db.prepare('DELETE FROM ' + t + ' WHERE user_id=?').run(userId); } catch (e) {}
  }
  return r;
}
function revokeAll(userId) {
  ensure();
  return D.db.prepare('UPDATE auth_tokens SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL').run(iso(Date.now()), userId).changes;
}
function revokeOne(token) {
  ensure();
  const t = String(token || '').trim(); if (!t) return 0;
  return D.db.prepare('UPDATE auth_tokens SET revoked_at=? WHERE hash=? AND revoked_at IS NULL').run(iso(Date.now()), H(t)).changes;
}
function activeCount(userId) {
  ensure();
  return D.db.prepare("SELECT COUNT(*) c FROM auth_tokens WHERE user_id=? AND kind='refresh' AND revoked_at IS NULL AND expires > ?").get(userId, iso(Date.now())).c;
}
module.exports = { ensure, COLUMNS, mintRefresh, rotate, endSessions, purgeUser, revokeAll, revokeOne, accessToken, activeCount, ACCESS_MIN, REFRESH_DAYS, H };
