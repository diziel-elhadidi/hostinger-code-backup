'use strict';
// إصلاح مشغلات على برود بتستخدم نص بين علامتي تنصيص مزدوجة.
//
// المشكلة: ٤ مشغلات (trg_del_truck_agent_links, trg_del_driver_links, trg_del_truck_owner_links,
// trg_del_op_stage_events) مكتوب فيها النص كده: VALUES ("truck_agent_links",1,...,"trigger")
// في SQLite القياسي التنصيص المزدوج ده «اسم عمود»، وبيرجع نص بس في وضع DQS القديم.
// التطبيق شغال على node:sqlite اللي مش بيقبل الحيلة دي، فالنتيجة:
//   DELETE على truck_agent_links / driver_links / truck_owner_links / op_stage_events بيرمي
//   "no such column" — يعني الحذف من الجداول دي مقفول على برود.
// المشغلات دي مش موجودة في الريبو (اتعملت على القاعدة مباشرة)، فالإصلاح لازم يتعمل على القاعدة.
//
// الاستخدام:
//   node ops/fix-dq-triggers.js <path-to-app.db>            # فحص بس
//   node ops/fix-dq-triggers.js <path-to-app.db> --apply    # إصلاح فعلي

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = process.argv[2];
const apply = process.argv.includes('--apply');
const dryRun = process.argv.includes('--dry-run');   // UJ-MONEY-04: فحص صريح قبل التشغيل على برود
if (!dbPath) { console.error('لازم مسار قاعدة البيانات كأول وسيط'); process.exit(2); }
const abs = path.resolve(dbPath);
if (!fs.existsSync(abs)) { console.error('مفيش ملف قاعدة في: ' + abs); process.exit(2); }

const db = new DatabaseSync(abs);
db.exec('PRAGMA busy_timeout = 10000');
const DQT = require('../dqtrig');   // 2026-12-21 (UJ-MONEY-04): نفس المنطق اللي الحارس والاختبار بيستخدموه — مصدر واحد
const trg = db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type='trigger'").all();
const bad = DQT.scan(db).map(t => ({ name: t.name, tbl_name: t.table, sql: t.sql }));

console.log('قاعدة البيانات: ' + abs);
console.log('وضع التشغيل: ' + (apply ? 'إصلاح فعلي (--apply)' : (dryRun ? 'dry-run صريح — مفيش كتابة' : 'فحص بس — مفيش كتابة')));
console.log('إجمالي المشغلات: ' + trg.length + ' · فيها نص بين تنصيص مزدوج: ' + bad.length);

const fixedSql = DQT.fixedSql;

const plan = [];
for (const t of bad) {
  const sql2 = fixedSql(t.sql);
  if (!sql2 || sql2 === t.sql) { console.log('  - ' + t.name + ': مش قادر أولّد نسخة مصلحة — هيتساب زي ما هو'); continue; }
  plan.push({ name: t.name, tbl: t.tbl_name, sql2 });
  console.log('  - ' + t.name + ' على ' + t.tbl_name + ': هيتعاد إنشاؤه بعلامات تنصيص مفردة');
}

if (!plan.length) { console.log('النتيجة: مفيش مشغلات محتاجة إصلاح.'); process.exit(0); }
if (!apply) { console.log('النتيجة: فحص بس (dry-run). للتنفيذ: --apply — والسكربت بياخد نسخة كاملة من القاعدة قبل أي تغيير (VACUUM INTO) ويتحقق إنها مش فاضية.'); process.exit(0); }

const backup = abs + '.pre-dqfix-' + new Date().toISOString().replace(/[:.]/g, '') + '.db';
db.exec("VACUUM INTO '" + backup.replace(/'/g, "''") + "'");
const bstat = fs.statSync(backup);
if (bstat.size < 4096) { console.error('النسخة اللي اتاخدت فاضية — وقفت.'); process.exit(1); }
console.log('نسخة احتياطية: ' + backup + ' (' + bstat.size + ' بايت)');

db.exec('BEGIN');
try {
  for (const p of plan) { db.exec('DROP TRIGGER "' + p.name + '"'); db.exec(p.sql2); }
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  console.error('فشل الإصلاح واترجع كل حاجة: ' + ((e && e.message) || e));
  process.exit(1);
}

let bad2 = 0;
for (const p of plan) {
  try { db.prepare('DELETE FROM "' + p.tbl + '" WHERE 0').run(); console.log('  ✓ DELETE على ' + p.tbl + ' بقى شغال'); }
  catch (e) { bad2++; console.log('  ✗ DELETE على ' + p.tbl + ' لسه بيفشل — ' + e.message); }
}
const still = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger'").all().filter(t => /VALUES\s*\(\s*"/.test(t.sql || '')).length;
console.log('مشغلات لسه فيها نص بين تنصيص مزدوج: ' + still);
console.log('النتيجة: ' + (bad2 === 0 && still === 0 ? 'تم' : 'فشل'));
console.log('الرجوع لو احتاج: انسخ الملف ' + backup + ' مكان ' + abs + ' وأعد تشغيل الخدمة.');
process.exit(bad2 === 0 && still === 0 ? 0 : 1);
