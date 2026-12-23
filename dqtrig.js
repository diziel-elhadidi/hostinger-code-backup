'use strict';
// dqtrig.js — كشف وإصلاح المشغلات المكتوبة بنص بين علامتي تنصيص مزدوجة (بند UJ-MONEY-04).
//
// ليه: في SQLite التنصيص المزدوج معناه «اسم عمود» مش نص. المشغلات الأربعة على برود
// (trg_del_truck_agent_links · trg_del_driver_links · trg_del_truck_owner_links · trg_del_op_stage_events)
// كانت مكتوبة VALUES ("truck_agent_links",1,…,"trigger")، والتطبيق شغال على node:sqlite اللي مش بيقبل
// وضع DQS القديم، فكل DELETE على الجداول دي كان بيرمي "no such column" — يعني الحذف مقفول.
//
// المشغلات دي مش في الريبو (اتعملت على القاعدة مباشرة)، فالحارس هنا بيفحص القاعدة نفسها:
//   scan(db)     → قايمة المشغلات اللي فيها نص بين تنصيص مزدوج
//   repair(db)   → بيعيد إنشاءهم بعلامات تنصيص مفردة (بدون كتابة لو مفيش حاجة)
//   assertClean  → بيرمي لو فيه واحد لسه
// والفحص بيتنادى وقت الإقلاع (db.js) عشان المشكلة تبان في اللوج مش تفضل مبلوعة، وبعد أي استرجاع نسخة.
const BAD_RE = /VALUES\s*\(\s*"/;

function triggers(db) {
  try { return db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type='trigger'").all(); }
  catch (e) { return []; }
}
function scan(db) {
  return triggers(db).filter((t) => BAD_RE.test(String(t.sql || '')))
    .map((t) => ({ name: t.name, table: t.tbl_name, sql: t.sql }));
}
function fixedSql(sql) {
  const i = String(sql || '').indexOf('VALUES');
  if (i < 0) return null;
  return sql.slice(0, i) + sql.slice(i).replace(/"([^"]*)"/g, "'$1'");
}
function repair(db) {
  const bad = scan(db);
  const out = { found: bad.length, fixed: [], failed: [] };
  if (!bad.length) return out;
  db.exec('BEGIN');
  try {
    for (const t of bad) {
      const sql2 = fixedSql(t.sql);
      if (!sql2 || sql2 === t.sql) { out.failed.push({ name: t.name, why: 'مش قادر أولّد نسخة مصلحة' }); continue; }
      db.exec('DROP TRIGGER "' + String(t.name).replace(/"/g, '""') + '"');
      db.exec(sql2);
      out.fixed.push(t.name);
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (e2) {
    console.error('[swallow-fixed] dqtrig.js:44 — الكتابة فشلت:', e2 && e2.message);
}
    out.failed.push({ name: '*', why: String((e && e.message) || e) });
  }
  return out;
}
function assertClean(db) {
  const bad = scan(db);
  if (bad.length) throw new Error('مشغلات بنص بين تنصيص مزدوج (الحذف مقفول عليها): ' + bad.map((b) => b.name + ' على ' + b.table).join(' · '));
  return true;
}
// فحص وقت الإقلاع: قراءة بس. بيسجل بصوت عالي ومش بيوقف التطبيق.
function bootCheck(db, onFound) {
  try {
    const bad = scan(db);
    if (!bad.length) return [];
    const names = bad.map((b) => b.name + ' على ' + b.table);
    console.error('[DQTRIG] ' + bad.length + ' مشغل بنص بين تنصيص مزدوج — الحذف على الجداول دي بيرمي no such column: ' + names.join(' · '));
    try { require('./procsafe').alert('dq_triggers', new Error(names.join(' · ')), { where: 'dqtrig:boot', count: bad.length }); } catch (e) {}
    try { if (typeof onFound === 'function') onFound(bad); } catch (e) {}
    return bad;
  } catch (e) { return []; }
}
// سبب منع النسخ الاحتياطي: نسخة بتتاخد دلوقتي بتحفظ المشغلات المكسورة معاها، فأي استرجاع ليها
// بيرجّع العيب. المنع مقصود ومؤقت لحد ما الإصلاح اليدوي يتنفذ (قرار main ٢١ ديسمبر: مفيش كتابة تلقائية على القاعدة).
function blockReason(db) {
  const bad = scan(db);
  if (!bad.length) return null;
  return 'النسخ الاحتياطي موقوف لحد ما مشغلات الحذف تتصلح: ' + bad.length + ' مشغل بنص بين تنصيص مزدوج ('
    + bad.map((b) => b.name).slice(0, 4).join(' · ') + '). الإصلاح: node ops/fix-dq-triggers.js <path-to-app.db> --apply بعد نسخة متحققة.';
}
module.exports = { scan, repair, fixedSql, assertClean, bootCheck, blockReason, BAD_RE };
