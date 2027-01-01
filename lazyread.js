'use strict';
/* ============================================================================
   lazyread.js — LAZY-TABLES-SILENT-EMPTY (C-LAZY-TABLES-SILENT-EMPTY · ١ يناير ٢٠٢٧)
   ----------------------------------------------------------------------------
   جداول كتير بتتعمل كسول (أول ما شاشتها تتفتح أو من ensure() في موديولها). القراءة
   من الدفتر/الحسابات قبل كده كانت بتقع على «no such table» وترجع فاضي — قيود تختفي.
   القاعدة: «جدول مش موجود» ⇒ نعمل الجداول الناقصة من schema.sql ونقرا تاني مرة واحدة.
   لو لسه مش موجود أو أي خطأ تاني ⇒ الخطأ بيطلع للمستدعي (هو اللي يقرر يعلّم ولا يرمي).
   ============================================================================ */
const isMissing = (e) => /no such table/i.test(String((e && e.message) || e || ''));

function withTable(fn, where) {
  try { return fn(); } catch (e) {
    if (!isMissing(e)) throw e;
    const D = require('./db');
    let made = null;
    try { made = require('./schemaboot').createMissingTables(D.db); } catch (x) { throw e; }
    try { require('./procsafe').note('lazy_table_created_on_read', e, { where: where || null, created: (made && made.created) || [] }); } catch (x) { }
    return fn();
  }
}

module.exports = { withTable, isMissing };
