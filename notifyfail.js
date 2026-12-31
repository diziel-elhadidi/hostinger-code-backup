'use strict';
// 2026-12-21 (أمر main): نمط واحد لفشل الإشعار — أي إشعار بيقع بيتسجل هنا (الوحدة · المرجع · عدد المستلمين · السبب)
// بدل ما يختفي في catch فاضي أو console.error. الصمت + نجاح كاذب = الباج اللي إحنا بنصلحه.
// القاعدة: أي إشعار بيفشل، السبب يتكتب في صف — الجدول ده هو الصف العام، وأي عملية عندها صف خاص بتكتب فيه كمان.
// UJ-NOTIF-01 (2026-12-22): كان بياخد D مرة واحدة عند التحميل. لو notifyfail اتحمّل قبل ما db.js
// يكمّل تصديره (دائرة تحميل)، _db().db بيفضل undefined وكل record() بيفشل في صمت — مفيش صف بيتكتب خالص.
// الحل: نطلب db جوّه كل دالة.
const _db = () => require('./db');
let _ready = false;
function ensure() {
  if (_ready) return;
  try {
    _db().db.exec("CREATE TABLE IF NOT EXISTS notify_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, module TEXT, ref TEXT, recipients INTEGER, error TEXT, dept TEXT)");
    // 2026-12-22 (أمر main): عمود القسم — الفشل يتوجّه للقسم المسؤول (افتراضي «الأمن والـIT») بدل ما يفضل صف مجهول
    try { const has = _db().db.prepare("SELECT 1 FROM pragma_table_info('notify_failures') WHERE name='dept'").get(); if (!has) _db().db.exec("ALTER TABLE notify_failures ADD COLUMN dept TEXT"); } catch (e) {}
    _ready = true;
  } catch (e) { _ready = false; }
}
function record(meta, err) {
  ensure();
  const m = meta || {};
  const error = String((err && err.message) || err || 'فشل الإشعار').slice(0, 300);
  try {
    _db().db.prepare('INSERT INTO notify_failures(at,module,ref,recipients,error,dept) VALUES(?,?,?,?,?,?)')
      .run(typeof _db().now === 'function' ? _db().now() : new Date().toISOString(), String(m.module || '').slice(0, 60), String(m.ref || '').slice(0, 120), Number(m.recipients || 0), error, String(m.dept || 'الأمن والـIT').slice(0, 60));
  } catch (e) { try { process.stderr.write('notifyfail: ' + error + '\n'); } catch (x) { process.stderr.write('notifyfail: record failed\n'); } }
  return error;
}
function list(opt) {
  ensure();
  const o = opt || {};
  const lim = Math.min(Math.max(parseInt(o.limit, 10) || 50, 1), 500);
  try {
    if (o.module) return _db().db.prepare('SELECT * FROM notify_failures WHERE module=? ORDER BY id DESC LIMIT ?').all(String(o.module), lim);
    return _db().db.prepare('SELECT * FROM notify_failures ORDER BY id DESC LIMIT ?').all(lim);
  } catch (e) { return []; }
}
function countSince(iso) {
  ensure();
  try { return _db().db.prepare('SELECT COUNT(*) c FROM notify_failures WHERE at>=?').get(String(iso || '')).c; } catch (e) { return 0; }
}
// NOTIFY-FAIL-STATS (٣١ ديسمبر ٢٠٢٦): رقم واحد يبان في /health — «إشعارات فشلت» بدل ما تدور في اللوج.
function stats() {
  ensure();
  const db = _db().db;
  const since24 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const total = (db.prepare('SELECT COUNT(*) c FROM notify_failures').get() || {}).c || 0;
  const last24 = (db.prepare('SELECT COUNT(*) c FROM notify_failures WHERE at >= ?').get(since24) || {}).c || 0;
  const top = db.prepare('SELECT module, COUNT(*) c FROM notify_failures WHERE at >= ? GROUP BY module ORDER BY c DESC LIMIT 5').all(since24);
  const lastRow = db.prepare('SELECT at, module, error FROM notify_failures ORDER BY at DESC LIMIT 1').get() || null;
  return { total: total, last_24h: last24, by_module: top.map((r) => ({ module: r.module, count: r.c })), last: lastRow };
}
module.exports = { record, list, countSince, ensure, stats };
