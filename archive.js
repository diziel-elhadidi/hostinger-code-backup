'use strict';
// 2026-12-08: الأرشيف بدل الحذف (قرار محمد عبر Main) — عمود is_archived على الكيانات التي فيها بيانات تجربة.
// الصفوف المؤرشفة بتفضل في الداتابيز وبتفضل بترّد في الخرايط (أسماء السواقين في النقلات)، وبتتشال من القوايم والعدادات.
const D = require('./db');
const TABLES = ['drivers', 'parties', 'trucks', 'operations', 'users', 'offers', 'leads'];   // 2026-12-08: الفرص التجريبية أيضًا (بند محمد)
for (const t of TABLES) {
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name));
    if (!cols.has('is_archived')) D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN is_archived INTEGER DEFAULT 0');
  } catch (e) { /* الجدول غير موجود في هذه النسخة */ }
}
module.exports = { TABLES };
