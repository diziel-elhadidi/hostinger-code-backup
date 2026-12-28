'use strict';
/**
 * depositexempt.js — إعفاء الديبوزيت **يدوي** من لوحة التحكم، مش تلقائي بنسبة توثيق.
 *
 * مصدر القرار: محمد ٢٨ ديسمبر ٨:٠٧م (عبر main) — «مفيش إعفاء من الديبوزيت للفردي في الوضع
 * الافتراضي؛ محمد يقدر يعدّيه من لوحة التحكم». يعني:
 *   • الفردي بيدفع ديبوزيت دايمًا افتراضيًا، ونسبة التوثيق **مش** بتعفي لوحدها.
 *   • الإعفاء قرار يدوي على عميل محدد: مين عمله · إمتى · السبب.
 *   • صلاحية الإعفاء للمالك/الإدارة بس (المحاسب لأ).
 *   • الإعفاء ساري للعميل لحد ما يتشال، وكل إعفاء/إلغاء بيتسجل في التدقيق.
 */

const MANAGERS = ['admin', 'owner', 'management'];

function ensure(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('depositexempt: محتاج db');
  db.exec("CREATE TABLE IF NOT EXISTS deposit_exemptions (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, reason TEXT, granted_by TEXT, granted_at TEXT, revoked_by TEXT, revoked_at TEXT, revoke_reason TEXT, active INTEGER NOT NULL DEFAULT 1)");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS deposit_exemptions_one ON deposit_exemptions(party) WHERE active=1');
}

function activeFor(db, party) {
  ensure(db);
  const code = String(party || '').trim();
  if (!code) return null;
  return db.prepare('SELECT * FROM deposit_exemptions WHERE party=? AND active=1 ORDER BY id DESC LIMIT 1').get(code) || null;
}

function grant(db, input, deps) {
  ensure(db);
  const b = input || {}; const d = deps || {};
  const role = String(b.role || '');
  if (MANAGERS.indexOf(role) < 0) { const e = new Error('الإعفاء من الديبوزيت للمالك/الإدارة بس.'); e.status = 403; e.code = 'NOT_MANAGER'; throw e; }
  const party = String(b.party || '').trim();
  if (!party) { const e = new Error('حدّد العميل.'); e.status = 400; e.code = 'NO_PARTY'; throw e; }
  const reason = String(b.reason || '').trim();
  if (!reason) { const e = new Error('اكتب سبب الإعفاء — مفيش إعفاء بلا سبب.'); e.status = 400; e.code = 'NO_REASON'; throw e; }
  if (activeFor(db, party)) { const e = new Error('العميل ده معفي بالفعل.'); e.status = 409; e.code = 'ALREADY_EXEMPT'; throw e; }
  const at = String(b.at || new Date().toISOString());
  const r = db.prepare('INSERT INTO deposit_exemptions (party, reason, granted_by, granted_at, active) VALUES (?,?,?,?,1)').run(party, reason, b.by || null, at);
  try { if (typeof d.audit === 'function') d.audit(b.by || 'system', 'deposit_exempt_grant', 'parties', party, { reason: reason, role: role }); } catch (e) {}
  return db.prepare('SELECT * FROM deposit_exemptions WHERE id=?').get(r.lastInsertRowid) || null;
}

function revoke(db, party, input, deps) {
  ensure(db);
  const b = input || {}; const d = deps || {};
  const role = String(b.role || '');
  if (MANAGERS.indexOf(role) < 0) { const e = new Error('إلغاء الإعفاء للمالك/الإدارة بس.'); e.status = 403; e.code = 'NOT_MANAGER'; throw e; }
  const row = activeFor(db, party);
  if (!row) { const e = new Error('العميل ده مش معفي أصلًا.'); e.status = 404; e.code = 'NOT_EXEMPT'; throw e; }
  db.prepare('UPDATE deposit_exemptions SET active=0, revoked_by=?, revoked_at=?, revoke_reason=? WHERE id=?')
    .run(b.by || null, String(b.at || new Date().toISOString()), String(b.reason || '').trim() || null, row.id);
  try { if (typeof d.audit === 'function') d.audit(b.by || 'system', 'deposit_exempt_revoke', 'parties', String(party || ''), { reason: String(b.reason || '').trim() || null }); } catch (e) {}
  return true;
}

module.exports = { ensure, activeFor, grant, revoke, MANAGERS };
