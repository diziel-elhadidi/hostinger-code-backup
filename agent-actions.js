'use strict';
// 2026-12-13: سجل أفعال الوكلاء — جدول مستقل عن action_log (action_log الخاص بالنشر).
// كل فعل يُكتب مرة واحدة، بالنتيجة الحقيقية: allowed=1 أو allowed=0، والسبب، والمصدر (file:line) الذي نادى.
// الكتابة عمرها ما تكسر الفعل نفسه: أي خطأ هنا بيتسجّل في الكونسول وبس.
let ready = false;
function ensure(D) {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS agent_actions (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, agent TEXT, action TEXT NOT NULL, target TEXT, allowed INTEGER NOT NULL DEFAULT 0, reason TEXT, source TEXT)");
  ready = true;
}
function log(D, o) {
  try {
    ensure(D);
    const at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    D.db.prepare('INSERT INTO agent_actions(at,agent,action,target,allowed,reason,source) VALUES(?,?,?,?,?,?,?)')
      .run(at, String((o && o.agent) || ''), String((o && o.action) || ''), String((o && o.target) || ''), o && o.allowed ? 1 : 0, String((o && o.reason) || ''), String((o && o.source) || ''));
  } catch (e) { try { console.error('agent_actions log failed:', e.message); } catch (_) {} }
}
const seen = new Set();
// قراءة متكررة (استعلام شاشة/دردشة) تُسجل مرة واحدة في الساعة لكل وكيل+فعل+هدف — وليس كل طلب.
function logRead(D, o) {
  const k = String(o.agent) + '|' + String(o.action) + '|' + String(o.target) + '|' + new Date().toISOString().slice(0, 13);
  if (seen.has(k)) return;
  seen.add(k);
  log(D, o);
}
module.exports = { log, logRead, ensure };
