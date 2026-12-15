'use strict';
// 2026-12-15 (قرار محمد): idempotency على المسارات الداخلية.
// نفس المفتاح من نفس المستخدم على نفس المسار = نفس النتيجة المحفوظة، مفيش صف جديد ولا مرفق تاني ولا تنبيه تاني.
// العميل بيبعت المفتاح في هيدر Idempotency-Key (أو X-Idempotency-Key). من غير مفتاح: السلوك زي الأول بالظبط.
const D = require('./db');
let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS idem_internal (user_id INTEGER NOT NULL, endpoint TEXT NOT NULL, idem_key TEXT NOT NULL, response TEXT, at TEXT, PRIMARY KEY (user_id, endpoint, idem_key))");
  ready = true;
}
function keyOf(req) {
  try {
    const h = (req && req.headers) || {};
    return String(h['idempotency-key'] || h['x-idempotency-key'] || '').trim().slice(0, 120);
  } catch (e) { return ''; }
}
function prior(userId, endpoint, key) {
  if (!key || !userId) return null;
  ensure();
  try {
    const r = D.db.prepare('SELECT response FROM idem_internal WHERE user_id=? AND endpoint=? AND idem_key=?').get(userId, endpoint, key);
    return r && r.response ? JSON.parse(r.response) : null;
  } catch (e) { return null; }
}
function save(userId, endpoint, key, resp) {
  if (!key || !userId) return;
  ensure();
  try { D.db.prepare('INSERT OR REPLACE INTO idem_internal(user_id,endpoint,idem_key,response,at) VALUES(?,?,?,?,?)').run(userId, endpoint, key, JSON.stringify(resp || {}), D.now()); } catch (e) {}
}
function replay(resp) { return Object.assign({}, resp || {}, { idempotent_replay: true }); }
module.exports = { ensure, keyOf, prior, save, replay };
