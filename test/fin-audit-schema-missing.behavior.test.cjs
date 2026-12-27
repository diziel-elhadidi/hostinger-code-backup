'use strict';
// ============================================================================
// FIN-AUDIT-SCHEMA-MISSING — جدول وتريجرات التدقيق المالي بيتركّبوا على قاعدة فاضية
//   fin_audit + التريجرات كانوا على برود بس — قاعدة جديدة كانت بتقبل كتابات مالية
//   من غير أي أثر في fin_audit.
//   الإصلاح: 19d70607 · الأب: 19d70607^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('finaudit-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'FIN-AUDIT-SCHEMA-MISSING';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
try {
  const obj = (t, n) => D.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type=? AND name=?").get(t, n).n;
  ok('جدول fin_audit موجود بعد الإقلاع على قاعدة فاضية', obj('table', 'fin_audit') === 1);
  const trg = D.db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'fin_audit_%'").all().map((x) => x.name);
  ok('تريجرات التدقيق المالي مركّبة (٤ على الأقل)', trg.length >= 4, trg);
  // كتابة مالية حقيقية → لازم تسيب أثر في fin_audit
  D.db.prepare('INSERT INTO ledger(operation,offer,type,net,currency,void,review) VALUES(?,?,?,?,?,?,?)').run('OP-FA1', 'OF-FA1', 'تحصيل من عميل', 5000, 'جنيه', '', 'معتمد');
  const rows = D.db.prepare("SELECT tbl, op, amount FROM fin_audit WHERE tbl='ledger'").all();
  ok('الكتابة في الدفتر اتسجلت في fin_audit', rows.length >= 1, rows.slice(0, 2));
  ok('والسجل فيه المبلغ ٥٠٠٠', rows.some((r) => +r.amount === 5000), rows.map((r) => r.amount));
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
