'use strict';
// MISSING-TABLES-SWALLOW-WRITES: إقلاع التطبيق (db.js) لوحده لازم يعمل الجداول المعرّفة في schema.sql، عشان الكتابة ماتقعش.
const N = require('./_named')('MISSING-TABLES-SWALLOW-WRITES');
const D = N.req('db');
for (const t of ['content_items', 'doc_decision']) {
  N.ok(!!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t), 'بعد الإقلاع جدول ' + t + ' موجود', 'no such table: ' + t);
}
N.done();
