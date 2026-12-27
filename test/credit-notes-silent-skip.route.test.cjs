'use strict';
// CREDIT-NOTES-SILENT-SKIP — إشعار الدائن بيتعمل فعلاً من الراوت ومايتخطاش في صمت.
//   العيب (d476191e): creditnotes.js مكتوب بالكامل بس مالوش أي require في التطبيق، وensure()
//   عمرها ما اتنادت ⇒ /api/credit-notes مسار مش موجود وجدول credit_notes مش موجود على برود،
//   فأي إشعار دائن كان بيتخطى في صمت.
//   الإصلاح: 4ee06617 (caproom.route بيسلّم لـcreditnotes.route + ensure() عند الإقلاع).
//   التيست بيقيس من الـAPI الحقيقي (سيرفر كامل + قاعدة كاملة)، مش من نص الكود.
//   node test/credit-notes-silent-skip.route.test.cjs
const N = require('./_named')('CREDIT-NOTES-SILENT-SKIP');
const H = require('./_evharness').boot('cnroute');

(async () => {
  const cl = N.codeOf(H.D.insert('parties', { name: 'شركة أ', type: 'عميل مباشر', status: 'نشط' }, 'test'));
  H.D.bump();
  const ck = H.sess(H.user('acc1', 'accountant'));

  const r = await H.call('POST', '/api/credit-notes', { cookie: ck, body: { party: cl, subtotal: 1000, vat_rate: 14, reason: 'فرق تحميل', issue_date: '2026-12-24' } });
  const doc = r.json || {};
  N.ok(r.status === 200 && /^CN-\d{4}-\d+$/.test(String(doc.code || '')),
    'إصدار إشعار دائن من الراوت بيرجّع مستند مرقّم CN-YYYY-NNNN',
    'status=' + r.status + ' · ' + String(r.body || '').slice(0, 200));
  N.ok(Math.abs((+doc.total) - 1140) <= 0.011 && Math.abs((+doc.vat_amount) - 140) <= 0.011,
    'الإجمالي = ١٠٠٠ + ضريبة ١٤٪ = ١١٤٠ (ضريبة ١٤٠)',
    'total=' + doc.total + ' vat=' + doc.vat_amount);

  let row = null;
  try { row = H.db.prepare('SELECT code, total, status FROM credit_notes WHERE code=?').get(String(doc.code || '')); } catch (e) { row = null; }
  N.ok(!!row && Math.abs((+row.total) - 1140) <= 0.011,
    'الإشعار اتحفظ في جدول credit_notes (مش اتخطى بصمت)',
    row || 'مفيش صف');

  const list = await H.call('GET', '/api/credit-notes', { cookie: ck });
  const lj = list.json || {};
  N.ok(list.status === 200 && +lj.count === 1,
    'الإشعار ظاهر في قايمة الراوت',
    'status=' + list.status + ' · ' + String(list.body || '').slice(0, 160));

  const dk = H.sess(H.user('drv1', 'driver'));
  const denied = await H.call('GET', '/api/credit-notes', { cookie: dk });
  N.ok(denied.status === 403, 'السواق مايشوفش إشعارات الدائن (403)', 'status=' + denied.status);

  try { H.server.close(); } catch (e) { }
  N.done();
})();
