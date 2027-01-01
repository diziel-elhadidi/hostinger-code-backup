'use strict';
// 2026-12-22 (أمر main بعد فحص النسخ): عدّاد صفوف للجداول الكبيرة جوّه ميتاداتا الأرشيف.
// السبب: النسخة مشفّرة بمفتاح عام والخاص مش على السيرفر (بند ٤٣٢) — فمفيش طريقة نثبت إنها كاملة
// من غير فك تشفير. بعد كده كل نسخة بتحمل أعداد صفوفها وقت البناء، فالإثبات مش محتاج مفتاح.
const KEY_TABLES = ['users', 'offers', 'operations', 'invoices', 'transport_plans', 'parties', 'trucks', 'drivers', 'bol_payments', 'audit'];

// db: أي كائن فيه prepare().get() (node:sqlite DatabaseSync). بيرجع { جدول: عدد } — والجدول المش موجود = null
function countKeyTables(db, list) {
  const out = {};
  for (const t of (list || KEY_TABLES)) {
    try { out[t] = Number((db.prepare('SELECT count(*) c FROM ' + t).get() || {}).c || 0); }
    catch (e) { out[t] = null; }
  }
  return out;
}

// مقارنة بسيطة بين ميتاداتا نسختين — بترجّع الفروق اللي تستاهل انتباه
function diffMeta(a, b) {
  const A = a || {}, B = b || {};
  const out = { tables: [A.tables || null, B.tables || null], bytes: [A.bytes || null, B.bytes || null], rows: {} };
  const ra = A.rows || {}, rb = B.rows || {};
  for (const k of Object.keys(Object.assign({}, ra, rb))) {
    const x = ra[k], y = rb[k];
    if (x !== y) out.rows[k] = [x == null ? null : x, y == null ? null : y];
  }
  return out;
}

module.exports = { KEY_TABLES, countKeyTables, diffMeta };
