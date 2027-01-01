'use strict';
// paytermsaccept.js — قبول شروط الدفع للشركة/الوكيل قبل التحميل (بند PAYGATE-INDIVIDUAL-ONLY 2701 · BR02-DEPOSIT-INDIVIDUAL-ONLY 2877)
// القاعدة (قرار main ١ يناير ٢٠٢٧): الفردي بس اللي بيقف على العربون. الشركة والوكيل بيعدّوا
// **بقبول صريح لشروط الدفع** مسجّل باسم اللي قبله ووقته — مش بحقل قديم ولا owner_ok.
// الافتراضي مقفول: مفيش قبول = مفيش تحميل. القبول سطر واحد لكل نقلة، وإعادة القبول بتحدّث السطر
// وتتسجل في التدقيق (payterms_accept) بكل مرة.
const D = require('./db');
const TABLE = 'op_payterms_accept';
function db(x) { return x || D.db; }
function ensure(x) {
  db(x).exec('CREATE TABLE IF NOT EXISTS ' + TABLE + ' (' +
    'op TEXT PRIMARY KEY, accepted_by TEXT NOT NULL, accepted_role TEXT, accepted_at TEXT NOT NULL,' +
    'note TEXT, recorded_by TEXT, is_test INTEGER DEFAULT 0)');
  return true;
}
function get(op, x) {
  try { ensure(x); return db(x).prepare('SELECT * FROM ' + TABLE + ' WHERE op=?').get(String(op || '')) || null; }
  catch (e) { return null; }   // قراءة فاشلة = مفيش قبول (فشل مغلق عند البوابة)
}
function accept(op, user, input, x) {
  const code = String(op || '').trim();
  if (!code) throw Object.assign(new Error('مفيش نقلة — القبول محتاج رقم النقلة.'), { status: 400, code: 'PAYTERMS_ACCEPT_NO_OP' });
  const b = input || {};
  const by = String(b.accepted_by || b.by_name || '').trim();
  if (by.length < 2) throw Object.assign(new Error('اكتب اسم اللي قبل شروط الدفع (المالك أو من ينوب عنه).'), { status: 400, code: 'PAYTERMS_ACCEPT_NO_NAME' });
  ensure(x);
  const at = new Date().toISOString();
  const who = String((user && (user.username || user.name)) || 'system');
  db(x).prepare('INSERT INTO ' + TABLE + ' (op, accepted_by, accepted_role, accepted_at, note, recorded_by) VALUES (?,?,?,?,?,?)' +
    ' ON CONFLICT(op) DO UPDATE SET accepted_by=excluded.accepted_by, accepted_role=excluded.accepted_role,' +
    ' accepted_at=excluded.accepted_at, note=excluded.note, recorded_by=excluded.recorded_by')
    .run(code, by, String(b.accepted_role || 'مالك'), at, String(b.note || '').slice(0, 300), who);
  try { D.audit(who, 'payterms_accept', 'operations', code, { accepted_by: by, accepted_role: String(b.accepted_role || 'مالك'), at: at, note: String(b.note || '').slice(0, 300) }); }
  catch (e) { try { require('./auditfail').write({ action: 'payterms_accept', entity: 'operations', entity_id: code, username: who, detail: { accepted_by: by } }, e); } catch (x2) {} }
  return get(code, x);
}
module.exports = { ensure, get, accept, TABLE };
