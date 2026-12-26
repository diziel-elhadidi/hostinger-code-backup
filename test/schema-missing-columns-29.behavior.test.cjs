'use strict';
// ============================================================================
// SCHEMA-MISSING-COLUMNS-29 — الجداول الخمسة بتتعمل من schema.sql بالكامل
//   العيب: ٥ جداول (debt_plans · debt_installments · debt_invoices · deposit_receipts · …)
//   كانت ناقصة أعمدة في schema.sql، فقاعدة جديدة تقلع بجدول ناقص الأعمدة وأول كتابة تفشل.
//   القياس سلوكي: قاعدة جديدة من الصفر ⇒ الأعمدة موجودة فعلاً في الجدول (PRAGMA) والكتابة بتعدي.
//   الإصلاح: 766718e5 · الأب: 766718e5^
//   node test/schema-missing-columns-29.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('schema5-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'SCHEMA-MISSING-COLUMNS-29';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const cols = (t) => { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name); } catch (e) { return []; } };
const NEED = {
  debt_plans: ['code', 'party', 'total', 'count', 'status', 'created_by', 'created_at'],
  debt_installments: ['plan', 'seq', 'due_date', 'amount', 'status'],
  debt_invoices: ['plan', 'party', 'total', 'created_by', 'created_at'],
  deposit_receipts: ['operation', 'amount', 'status'],
};
for (const [t, need] of Object.entries(NEED)) {
  const have = cols(t);
  ok('جدول ' + t + ' موجود وفيه أعمدة', have.length > 0, { table: t, columns: have.length });
  const missing = need.filter((c) => !have.includes(c));
  ok('أعمدة ' + t + ' كاملة', missing.length === 0, { missing });
}
// الكتابة على الأعمدة اللي كانت ناقصة بتعدي
let ins = null, err = null;
try {
  D.db.prepare("INSERT INTO debt_plans(code,party,total,count,currency,start_date,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run('DP-S5-1', 'CL-S5', 1200, 3, 'جنيه', '2026-12-27', 'نشط', 'tester', '2026-12-27T00:00:00Z');
  ins = D.db.prepare('SELECT COUNT(*) c FROM debt_plans').get().c;
} catch (e) { err = e; }
ok('فعل المستخدم: حفظ خطة مديونية بأعمدة created_by/created_at بينجح', ins === 1, err ? ('THROW: ' + err.message).slice(0, 160) : ins);
// الحكم على فعل المستخدم: الحفظ والقراءة والقيم — مش على وجود الجدول
let back = null, rerr = null;
try { back = D.db.prepare('SELECT code,party,total,count,status,created_by,start_date FROM debt_plans WHERE code=?').get('DP-S5-1'); } catch (e) { rerr = e; }
ok('الخطة بتترجع بالقراءة بعد الحفظ', !!back, rerr ? ('THROW: ' + rerr.message).slice(0, 160) : null);
ok('المبلغ زي ما دخل (١٢٠٠)', !!back && Number(back.total) === 1200, back && back.total);
ok('عدد الأقساط زي ما دخل (٣)', !!back && Number(back.count) === 3, back && back.count);
ok('تاريخ البداية زي ما دخل', !!back && String(back.start_date) === '2026-12-27', back && back.start_date);
ok('المنفّذ متسجل (created_by)', !!back && String(back.created_by) === 'tester', back && back.created_by);
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
