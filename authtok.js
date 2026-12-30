// 2026-12-13: refresh token — عقد v1.4 §16. توكن وصول قصير (30 دقيقة) + توكن تحديث طويل (60 يوم) مع rotation.
// التوكنات تُخزَّن هاش فقط (sha256) — القيمة الخام لا تُكتب في أي مكان.
const crypto = require('crypto');
const D = require('./db');
const H = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const iso = (ms) => new Date(ms).toISOString();
const ACCESS_MIN = 30, REFRESH_DAYS = 60;
const rnd = (n) => crypto.randomBytes(n).toString('hex');
const REUSE_GRACE_MS = 60000;   // 2026-12-22: نافذة سماح لإعادة المحاولة العادية قبل اعتبار التوكن الملغي مسروقًا

// 2026-12-16: الأعمدة التي يكتب فيها الكود. الجدول على برود أُنشئ بنسخة قديمة
// (created_at بدل created، ومن غير replaced_by/last_used)، و`CREATE TABLE IF NOT
// EXISTS` لا تعدّل جدولًا موجودًا — فكان التوكن يفشل في الصمت وبقي الجدول فارغًا.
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
// توكن وصول = صف جلسة عادي في sessions، فكل مسارات getUser تعمل به مثل الكوكي بالحرف
function accessToken(userId, device) {
  const tok = rnd(32), exp = iso(Date.now() + ACCESS_MIN * 60000), now = iso(Date.now());
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created,last_seen,demo) VALUES(?,?,?,?,?,0)').run(D.th(tok), userId, exp, now, now);   /* M17: هاش مش خام */
  return { token: tok, expires: exp };
}
function mintRefresh(userId, device) {
  ensure();
  const tok = rnd(48), exp = iso(Date.now() + REFRESH_DAYS * 864e5);
  D.db.prepare('INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created_at) VALUES(?,?,?,?,?,?)').run(userId, H(tok), 'refresh', exp, String(device || '').slice(0, 64), iso(Date.now()));
  return tok;
}
// التبديل: القديم يُلغى ويُكتب له replaced_by، والجديد يُولَّد. لا BEGIN (node:sqlite لا يدعم التداخل) — الترتيب آمن لو حدث فشل في منتصف الطريق
function rotate(token, device) {
  ensure();
  const t = String(token || '').trim(); if (!t) return { err: 'missing' };
  const row = D.db.prepare("SELECT * FROM auth_tokens WHERE hash=? AND kind='refresh'").get(H(t));
  if (!row) return { err: 'invalid' };
  if (row.revoked_at) {
    // 2026-12-22 (أمر main): كشف إعادة استخدام توكن التحديث — التوكن الملغي اللي بيترجع تاني بعد التبديل.
    // جوه ٦٠ ثانية = إعادة محاولة عادية (الرد العادي، ومنقفلش حاجة). بعدها = سرقة: بنقفل كل عيلة التوكنات.
    const _when = Date.parse(row.last_used || row.revoked_at || row.created_at) || 0;
    const _age = Date.now() - _when;
    if (row.replaced_by && _age > REUSE_GRACE_MS) {
      try { revokeAll(row.user_id); } catch (e) {}
      try { D.audit('system', 'refresh_reuse_detected', 'auth_tokens', String(row.user_id), { age_sec: Math.round(_age / 1000), token_id: row.id, replaced_by: row.replaced_by, device: String(row.device || '').slice(0, 40) }); } catch (e) {}
      try { const NT = require('./notify'); NT.safe(() => NT.notify([row.user_id], { title: 'اتقفلت جلساتك لأسباب أمان', body: 'فيه محاولة استخدام لتوكن دخول قديم بعد ما اتجدد. قفلنا كل الجلسات. سجّل دخول تاني، ولو مش إنت كلّم الدعم فورًا.', url: '/staff/', tag: 'reuse-' + row.user_id, type: 'auth' })); } catch (e) {}
      return { err: 'reuse', user_id: row.user_id };
    }
    return { err: 'revoked', user_id: row.user_id };
  }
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
module.exports = { ensure, COLUMNS, mintRefresh, rotate, endSessions, revokeAll, revokeOne, accessToken, activeCount, ACCESS_MIN, REFRESH_DAYS, REUSE_GRACE_MS, H };
