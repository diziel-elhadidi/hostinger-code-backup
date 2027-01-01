'use strict';
// UJ-RP-10 (بند 367): تصدير سجل التدقيق CSV — GET /api/audit-export (مدير النظام فقط).
// الزرار في شاشة التحكم رابط GET، والمسار القديم كان POST بس فكان بيرجع 404.
// نفس شكل تصدير العمليات: BOM + خلايا مهرّبة، وأحدث ٥٠٠٠ حدث.
const COLS = [['at', 'الوقت'], ['user', 'المستخدم'], ['action', 'الحدث'], ['entity', 'الجدول'], ['code', 'الكود'], ['detail', 'التفاصيل']];
const LIMIT = 5000;
const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function rows(limit) {
  const D = require('./db');
  const n = Math.max(1, Math.min(LIMIT, Number(limit) || LIMIT));
  return D.db.prepare('SELECT at, user, action, entity, code, detail FROM audit ORDER BY id DESC LIMIT ?').all(n);
}
function csv(list) {
  return '\uFEFF' + [COLS.map((c) => cell(c[1])).join(',')].concat((list || []).map((r) => COLS.map((c) => cell(r[c[0]])).join(','))).join('\r\n');
}
function build(limit) {
  const list = rows(limit);
  return { filename: 'audit-' + require('./cairoday').todayISO() + '.csv', csv: csv(list), count: list.length };
}
module.exports = { build, csv, rows, COLS, LIMIT };
