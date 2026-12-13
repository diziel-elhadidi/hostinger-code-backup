// 2026-12-13: refresh token — عقد v1.4 §16. توكن وصول قصير (30 دقيقة) + توكن تحديث طويل (60 يوم) مع rotation.
// توكنات التحديث والوصول بتتخزن هاش sha256 — القيمة الخام مش بتتكتب في أي مكان. (جلسات الويب نفسها اتحولت لهاش 2026-12-13)
const crypto = require('crypto');
const D = require('./db');
const H = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const iso = (ms) => new Date(ms).toISOString();
const ACCESS_MIN = 30, REFRESH_DAYS = 60;
const rnd = (n) => crypto.randomBytes(n).toString('hex');

function ensure() {
  D.db.exec("CREATE TABLE IF NOT EXISTS auth_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, hash TEXT UNIQUE, kind TEXT, expires TEXT, revoked_at TEXT, replaced_by TEXT, device TEXT, created TEXT, last_used TEXT)");
  D.db.exec("CREATE INDEX IF NOT EXISTS auth_tokens_user ON auth_tokens(user_id, kind)");
}
// توكن وصول = صف جلسة عادي في sessions، فكل مسارات getUser بتشتغل بيه زي الكوكي بالحرف
function accessToken(userId, device) {
  const tok = rnd(32), exp = iso(Date.now() + ACCESS_MIN * 60000), now = iso(Date.now());
  D.db.prepare('INSERT INTO sessions(token,user_id,expires,created,last_seen,demo) VALUES(?,?,?,?,?,0)').run(H(tok), userId, exp, now, now);
  return { token: tok, expires: exp };
}
function mintRefresh(userId, device) {
  ensure();
  const tok = rnd(48), exp = iso(Date.now() + REFRESH_DAYS * 864e5);
  D.db.prepare('INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created) VALUES(?,?,?,?,?,?)').run(userId, H(tok), 'refresh', exp, String(device || '').slice(0, 64), iso(Date.now()));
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
  const nw = rnd(48), exp = iso(Date.now() + REFRESH_DAYS * 864e5), now = iso(Date.now());
  const ins = D.db.prepare('INSERT INTO auth_tokens(user_id,hash,kind,expires,device,created) VALUES(?,?,?,?,?,?)').run(row.user_id, H(nw), 'refresh', exp, String(device || row.device || '').slice(0, 64), now);
  D.db.prepare('UPDATE auth_tokens SET revoked_at=?, replaced_by=?, last_used=? WHERE id=?').run(now, String(ins.lastInsertRowid), now, row.id);
  const acc = accessToken(row.user_id, device);
  return { user_id: row.user_id, refresh_token: nw, access_token: acc.token, access_expires: acc.expires };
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
module.exports = { ensure, mintRefresh, rotate, revokeAll, revokeOne, accessToken, activeCount, ACCESS_MIN, REFRESH_DAYS, H };
