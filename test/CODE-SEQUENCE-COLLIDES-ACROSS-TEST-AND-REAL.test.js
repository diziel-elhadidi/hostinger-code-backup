'use strict';
// ============================================================================
// CODE-SEQUENCE-COLLIDES-ACROSS-TEST-AND-REAL — ترقيم المستندات لازم يشوف النوعين
//
// العيب (١ يناير ٢٠٢٧): دوال الترقيم (nextCode) كانت بتقرا آخر كود بـSELECT عادي، وفلتر
// القراءة (rewriteTestFilter) بيضيف is_test=<علامة الجلسة>. يعني حساب حقيقي مايشوفش صفوف
// الاختبار، وحساب تيست مايشوفش الصفوف الحقيقية — فالترقيم بيرجّع نفس الكود اللي موجود
// ⇒ UNIQUE constraint failed عند إنشاء المستند التاني.
//
// القاعدة: الترقيم يقرا **بلا فلتر** (D.withTest) — نفس قاعدة db.js:834.
// الجداول المتأثرة (فيها is_test): credit_notes · deposit_receipts · debt_plans ·
// parties · offers · invoices · operations · payment_receipts.
// ============================================================================
const H = require('./_evharness').boot('codeseq');

(async () => {
  const D = H.D;
  const CN = require('../creditnotes');
  const uid = H.user('qa.codeseq', 'accountant');
  const u = { id: uid, username: 'qa.codeseq', name: 'QA Seq', role: 'accountant' };
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CL-SQ', 'عميل ترقيم', 'عميل مباشر', 'نشط', D.now());
  CN.ensure();

  const asReal = (fn) => D.reqCtx.run({ is_test: 0, party: '', username: 'qa.codeseq' }, fn);
  const asTest = (fn) => D.reqCtx.run({ is_test: 1, party: '', username: 'qa.codeseq' }, fn);
  const mk = (why) => CN.create({ party: 'CL-SQ', subtotal: 100, vat_rate: 14, issue_date: '2026-12-20', reason: why }, u);

  // (١) إشعار حقيقي ثم إشعار «تيست» ⇒ كودين مختلفين (كان بيرمي UNIQUE)
  const a = asReal(() => mk('حقيقي'));
  let b = null, err = null;
  try { b = asTest(() => mk('تيست')); } catch (e) { err = e; }
  H.ok('CODE-SEQUENCE · إشعار تيست بعد حقيقي مابيرميش UNIQUE', !err, err && String(err.message).slice(0, 120));
  H.ok('CODE-SEQUENCE · والكودين مختلفين', !!a && !!b && a.code !== b.code, (a && a.code) + ' · ' + (b && b.code));

  // (٢) والعكس: حقيقي بعد تيست
  let c = null, err2 = null;
  try { c = asReal(() => mk('حقيقي تاني')); } catch (e) { err2 = e; }
  H.ok('CODE-SEQUENCE · حقيقي بعد تيست مابيرميش UNIQUE', !err2, err2 && String(err2.message).slice(0, 120));
  H.ok('CODE-SEQUENCE · وتلات أكواد مختلفة', !!c && c.code !== a.code && c.code !== b.code, [a.code, b.code, c && c.code].join(' · '));

  // (٣) والصفوف التلاتة موجودة فعلًا في الجدول
  const rows = D.withTest(() => D.db.prepare('SELECT code,is_test FROM credit_notes ORDER BY id').all());
  H.ok('CODE-SEQUENCE · تلات صفوف في الجدول', rows.length === 3, JSON.stringify(rows));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
