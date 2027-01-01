'use strict';
// ============================================================================
// test/barrier-UI-288.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «التحميل بينزّل ملف .html مش PDF؛ العميل هيبعته لجهة ومش هيتفتح صح على الموبايل».
//   الحل المختار: صفحة طباعة جاهزة (المتصفح بيطلع PDF حقيقي) — الراوت GET /api/portal/statement/print.
//   الفحص على الراوت الحقيقي بحساب عميل: HTML نضيف + @media print + window.print + أرقام الكشف.
//   node test/barrier-UI-288.test.js
// ============================================================================
const B = require('./_barrier').boot('ui-288');
const T = require('./_barrier').harness('UI-288');

B.ins('parties', { code: 'CD-S1', name: 'شركة كشف', type: 'عميل مباشر', status: 'نشط' });
B.ins('invoices', { created_at: new Date().toISOString(), invoice_no: 'INV-S1', party_code: 'CD-S1', issue_date: '2026-12-01', due_date: '2026-12-20', currency: 'جنيه', subtotal: 10000, total: 10000, status: 'صادرة', is_test: 0 });
const uid = B.user('s1-client', 'portal', { party: 'CD-S1' });
const cookie = 'csid=' + B.sess(uid);

(async () => {
  const r = await B.call('GET', '/api/portal/statement/print', { cookie });
  T.ok(r.status === 200, 'GET /api/portal/statement/print → ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  T.ok(/text\/html/.test(String((r.headers || {})['Content-Type'] || (r.headers || {})['content-type'] || '')), 'بيرجّع HTML (صفحة طباعة مش ملف تنزيل)', r.headers);
  const b = String(r.body || '');
  T.ok(/@media print/.test(b), 'فيه ستايل طباعة (@media print)');
  T.ok(/window\.print\(\)/.test(b), 'وبيفتح طباعة المتصفح (PDF حقيقي من الجهاز)');
  T.ok(/كشف حساب/.test(b), 'العنوان «كشف حساب»');
  T.ok(/شركة كشف/.test(b), 'اسم العميل في الكشف');
  T.ok(/إجمالي الفواتير/.test(b) && /المستحق/.test(b), 'قسم الإجماليات ظاهر (فواتير · مدفوع · مستحق)', b.slice(-400));
  T.ok(!/Content-Disposition/i.test(JSON.stringify(r.headers || {})), 'مفيش Content-Disposition تنزيل ملف .html', r.headers);

  // الصلاحية محفوظة: حساب بلا صلاحية الأرقام مايشوفش الكشف
  const uid2 = B.user('s1-member', 'portal', { party: 'CD-S1', perms: JSON.stringify({ member: true, accounts: false }) });
  const r2 = await B.call('GET', '/api/portal/statement/print', { cookie: 'csid=' + B.sess(uid2) });
  T.ok(r2.status === 403, 'عضو من غير صلاحية «الحسابات» → ٤٠٣ (مش كشف مفتوح)', r2.status);
  T.done();
})();
