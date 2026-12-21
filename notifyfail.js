'use strict';
// 2026-12-21 (أمر main): نمط واحد لفشل الإشعار — أي إشعار بيقع بيتسجل هنا (الوحدة · المرجع · عدد المستلمين · السبب)
// بدل ما يختفي في catch فاضي أو console.error. الصمت + نجاح كاذب = الباج اللي إحنا بنصلحه.
// القاعدة: أي إشعار بيفشل، السبب يتكتب في صف — الجدول ده هو الصف العام، وأي عملية عندها صف خاص بتكتب فيه كمان.
const D = require('./db');
let _ready = false;
function ensure() {
  if (_ready) return;
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS notify_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, module TEXT, ref TEXT, recipients INTEGER, error TEXT)");
    _ready = true;
  } catch (e) { _ready = false; }
}
function record(meta, err) {
  ensure();
  const m = meta || {};
  const error = String((err && err.message) || err || 'فشل الإشعار').slice(0, 300);
  try {
    D.db.prepare('INSERT INTO notify_failures(at,module,ref,recipients,error) VALUES(?,?,?,?,?)')
      .run(typeof D.now === 'function' ? D.now() : new Date().toISOString(), String(m.module || '').slice(0, 60), String(m.ref || '').slice(0, 120), Number(m.recipients || 0), error);
  } catch (e) { try { process.stderr.write('notifyfail: ' + error + '\n'); } catch (x) { process.stderr.write('notifyfail: record failed\n'); } }
  return error;
}
function list(opt) {
  ensure();
  const o = opt || {};
  const lim = Math.min(Math.max(parseInt(o.limit, 10) || 50, 1), 500);
  try {
    if (o.module) return D.db.prepare('SELECT * FROM notify_failures WHERE module=? ORDER BY id DESC LIMIT ?').all(String(o.module), lim);
    return D.db.prepare('SELECT * FROM notify_failures ORDER BY id DESC LIMIT ?').all(lim);
  } catch (e) { return []; }
}
function countSince(iso) {
  ensure();
  try { return D.db.prepare('SELECT COUNT(*) c FROM notify_failures WHERE at>=?').get(String(iso || '')).c; } catch (e) { return 0; }
}
module.exports = { record, list, countSince, ensure };
