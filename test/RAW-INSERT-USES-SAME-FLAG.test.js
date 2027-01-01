'use strict';
// ============================================================================
// RAW-INSERT-USES-SAME-FLAG — الصف اللي بيكتبه المستخدم لازم يكون مقروء له
//
// العيب (١ يناير ٢٠٢٧): creditnotes · depositreceipts · debtplans · paymentreceipts
// بيعملوا INSERT خام وبيوسموا الصف بـisTestEnv() — يعني على بيئة التيست **أي صف** بيتوسم
// is_test=1 حتى لو صاحبه حساب حقيقي. وفلتر القراءة (rewriteTestFilter) بيضيف is_test=0
// لعلامة الجلسة. النتيجة: العميل بيعمل إشعار دائن، بياخد ٢٠٠، والصف مش موجود في أي قراءة.
// والفلتر مش بيتطفي على التيست: testFilterOn() بترجّع true إلا لو FORCE_TEST_FILTER=0.
//
// القاعدة الموحّدة: D.isTestStamp() = علامة صاحب العملية (reqCtx) وإلا علامة البيئة.
// ============================================================================
const H = require('./_evharness').boot('rawinsertflag');

(async () => {
  const D = H.D;
  const CN = require('../creditnotes');
  const uid = H.user('qa.rawflag', 'accountant');
  const u = { id: uid, username: 'qa.rawflag', name: 'QA Raw', role: 'accountant' };
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CL-RW', 'عميل خام', 'عميل مباشر', 'نشط', D.now());
  CN.ensure();

  // (١) حساب حقيقي (is_test=0 في الجلسة) على بيئة تيست ⇒ الصف بيتوسم ٠ وبيتقرا
  const n1 = D.reqCtx.run({ is_test: 0, party: '', username: 'qa.rawflag' }, () => CN.create({ party: 'CL-RW', subtotal: 1000, vat_rate: 14, issue_date: '2026-12-20', reason: 'خصم' }, u));
  H.ok('RAW-INSERT-USES-SAME-FLAG · الإشعار اتعمل واتقرا (مش null)', !!n1 && !!n1.code, JSON.stringify(n1 && n1.code));
  H.ok('RAW-INSERT-USES-SAME-FLAG · والوسم من صاحب العملية مش البيئة', !!n1 && Number(n1.is_test) === 0, n1 && String(n1.is_test));

  // (٢) حساب تيست (is_test=1) ⇒ بيتوسم ١ — القاعدة نفسها في الاتجاه التاني
  const n2 = D.reqCtx.run({ is_test: 1, party: '', username: 'qa.rawflag' }, () => CN.create({ party: 'CL-RW', subtotal: 500, vat_rate: 14, issue_date: '2026-12-20', reason: 'خصم تجريبي' }, u));
  H.ok('RAW-INSERT-USES-SAME-FLAG · حساب تيست ⇒ الصف بيتوسم ١', !!n2 && Number(n2.is_test) === 1, n2 && String(n2.is_test));

  // (٣) والاتنين متسجلين فعلاً في الجدول — مش وهم من view
  // القراءة هنا لازم تكون بلا فلتر (withTest) — إحنا بنعدّ الصفين اللي في الجدول فعلًا،
  // وده بالظبط الفرق اللي التيست بيقيسه: صف مش متوسم بعلامة الجلسة بيخفى عن صاحبه.
  const rows = D.withTest(() => D.db.prepare('SELECT code,is_test FROM credit_notes ORDER BY id').all());
  H.ok('RAW-INSERT-USES-SAME-FLAG · صفين في الجدول بوسمين مختلفين', rows.length === 2 && rows[0].is_test === 0 && rows[1].is_test === 1, JSON.stringify(rows));

  // (٤) نفس الدالة متصدّرة من db للاستخدام الموحّد
  H.ok('RAW-INSERT-USES-SAME-FLAG · D.isTestStamp موجودة', typeof D.isTestStamp === 'function');

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
