'use strict';
// ============================================================================
// PAY-METHODS-303 — وسيلة الدفع على دفعة الفاتورة: قايمة واحدة (payfields.METHODS)
//   ٢٥ ديسمبر ٢٠٢٦: قبل الباتش كانت وسيلة الدفع نص حر بيتحفظ زي ما هو
//   («شيك مؤجل ٩٠ يوم» اتسجل كأنه تحويل بنكي). بعد الباتش: ٦ قيم معتمدة بس،
//   وأي قيمة برّاها ٤٠٠، والفاضي يعدي (بيتحفظ NULL).
//   قبل الباتش: القيمة برّه القايمة كانت بتترجع ٢٠٠ ⇒ التيست بيفشل.
//   node test/pay-methods-303.test.js
// ============================================================================
const H = require('./_evharness').boot('paym303');
const PF = require('../payfields');
const ALLOWED = PF.METHODS;

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.ins('parties', { code: 'CL-PM', name: 'عميل دفع', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'آجل ٣٠ يوم', credit_days: 30, phone: '01000000331' });
  H.ins('invoices', {
    invoice_no: 'INV-303', op_code: 'OP-PM', party_code: 'CL-PM', party_name: 'عميل دفع',
    issue_date: today, due_date: today, currency: 'EGP', subtotal: 10000, vat_rate: 0, vat_amount: 0,
    total: 10000, status: 'صادرة', is_test: 0, created_at: new Date().toISOString(), created_by: 'qa'
  });

  H.ok(ALLOWED.length === 6, '٠) القايمة المعتمدة ٦ قيم بالظبط', ALLOWED.length);

  const u = H.user('qa-pm', 'accountant', { email_verified: 1 });
  const ck = H.sess(u);
  const pay = (body) => H.call('POST', '/api/invoices/INV-303/payments', { cookie: ck, body });

  for (const m of ALLOWED) {
    const r = await pay({ amount: 10, method: m, reference: 'REF-' + ALLOWED.indexOf(m) });
    H.ok(r.status === 200, '١) وسيلة معتمدة «' + m + '» = ٢٠٠', r.status + ' ' + String((r.json && r.json.error) || r.body || '').slice(0, 160));
  }

  const bad = await pay({ amount: 10, method: 'شيك مؤجل ٩٠ يوم', reference: 'REF-BAD' });
  H.ok(bad.status === 400, '٢) وسيلة برّه القايمة = ٤٠٠', bad.status + ' ' + String((bad.json && bad.json.error) || bad.body || '').slice(0, 200));
  H.ok(/غير معتمدة/.test(String((bad.json && bad.json.error) || '')), '٢ب) الرد بيسمّي السبب (وسيلة دفع غير معتمدة)', String((bad.json && bad.json.error) || '').slice(0, 160));

  const none = await pay({ amount: 10, reference: 'REF-NONE' });
  H.ok(none.status === 200, '٣) من غير وسيلة دفع = ٢٠٠ (مش إجباري)', none.status + ' ' + String((none.json && none.json.error) || none.body || '').slice(0, 160));

  // الحفظ الفعلي: مفيش صف محفوظ بوسيلة برّه القايمة
  const rows = H.db.prepare('SELECT method FROM invoice_payments WHERE invoice_no=?').all('INV-303').map((r) => String(r.method == null ? '' : r.method));
  const outside = rows.filter((m) => m && ALLOWED.indexOf(m) < 0);
  H.ok(outside.length === 0, '٤) مفيش صف محفوظ بوسيلة برّه القايمة', outside.join('|'));
  const lgAll = H.db.prepare('SELECT DISTINCT method FROM ledger').all().map((r) => String(r.method == null ? '' : r.method));
  const lgBad = lgAll.filter((m) => m && ALLOWED.indexOf(m) < 0);
  H.ok(lgAll.length > 0, '٥) دفتر اليومية اتكتب فيه قيد تحصيل', lgAll.join('|'));
  H.ok(lgBad.length === 0, '٥ب) كل وسائل الدفع في الدفتر من الستة المعتمدة', lgBad.join('|'));
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
