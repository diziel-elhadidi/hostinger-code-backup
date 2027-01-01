'use strict';
// test/shortage-approve-needs-creditnote.test.js — fail-closed لاعتماد العجز
// قرار main ٢٨ ديسمبر ٢٠٢٦ ٥:٣٣م: مفيش اعتماد عجز من غير إشعار دائن.
//   السبب: الإشعار الدائن هو المستند اللي بيخصم العجز في الدفتر (journal-invoice-vat-double-deduct.behavior.test.js).
//   إشعار على نقلة مش مفوترة مرفوض كمان (ضريبة على حاجة ماتحصّلتش)، فالاعتماد نفسه يترفض برسالة للمحاسب.
// بوابة الخطوة الإضافية (claims.js:201) بتطلب كلمة مرور الحساب — الهارنس بيعمل المستخدم بكلمة pw-<name>
const H = require('./_evharness').boot('shgate');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + ' — ' + JSON.stringify(x || '')); } else console.log('✓ ' + l); };

H.ins('parties', { code: 'CL-G', name: 'عميل بوابة', type: 'عميل' });
H.ins('operations', { code: 'OP-G1', client: 'CL-G', client_price: 10000, start_date: '2026-12-20', status: 'جاري التنفيذ', c_cur: 'جنيه', approval: 'معتمد' });
H.ins('operations', { code: 'OP-G2', client: 'CL-G', client_price: 10000, start_date: '2026-12-20', status: 'جاري التنفيذ', c_cur: 'جنيه', approval: 'معتمد' });
H.ins('invoices', { op_code: 'OP-G1', invoice_no: 'INV-G1', party_code: 'CL-G', issue_date: '2026-12-20', created_at: '2026-12-20T09:00:00Z',
  subtotal: 10000, vat_rate: 0.14, vat_amount: 1400, total: 11400, status: 'صادرة', currency: 'جنيه' });
H.ins('shortages', { code: 'SH-G1', operation: 'OP-G1', status: 'بانتظار القرار', created_by: 'maker', is_test: 0 });
H.ins('shortages', { code: 'SH-G2', operation: 'OP-G2', status: 'بانتظار القرار', created_by: 'maker', is_test: 0 });

// بوابة التصريح المالي (finpermit.check(u,'payments') في claims.js:194): الحساب لازم totp_enabled وتصريح ساري
// الهارنس بيحط DIZIEL_TEST_FAST_LOGIN=1 (سطر ٤١) — وده بيقفل الاعتماد المالي في fastlogin.guardMoney.
// بنشيله هنا عشان نمشي على نفس مسار الإنتاج (كلمة مرور الحساب + تصريح مالي).
delete process.env.DIZIEL_TEST_FAST_LOGIN;
const acctId = H.user('acc-gate', 'accountant', { totp_enabled: 1 });
try { H.ins('fin_permits', { username: 'acc-gate', capability: 'all', active: 1, granted_by: 'adm-test', granted_at: '2026-12-28', reason: 'تيست' }); }
catch (e) { console.log('WARN fin_permits: ' + e.message); }
const cAcct = H.sess(acctId);
const approve = (code, body) => H.call('POST', '/api/shortages/' + code + '/approve', { cookie: cAcct, body: Object.assign({ account_password: 'pw-acc-gate' }, body) });

(async () => {
  // (أ) نقلة بفاتورة ⇒ الاعتماد يعدي والإشعار بيتعمل بالمبلغ الصح
  const r1 = await approve('SH-G1', { c_amount: 500, s_amount: 0, note: 'عجز بضاعة' });
  ok(r1.status === 200, '(أ) اعتماد عجز على نقلة مفوترة يعدي (200)', { status: r1.status, body: String(r1.body).slice(0, 200) });
  const cn1 = D.db.prepare("SELECT subtotal,total,source FROM credit_notes WHERE op_code='OP-G1'").get();
  ok(cn1 && cn1.source === 'shortage' && Math.abs(+cn1.subtotal - 500) < 0.01 && Math.abs(+cn1.total - 570) < 0.01,
    '(أ) إشعار دائن ٥٠٠ + ضريبة ٧٠ = ٥٧٠', cn1);
  const sh1 = D.db.prepare("SELECT status FROM shortages WHERE code='SH-G1'").get();
  ok(sh1 && sh1.status === 'معتمد', '(أ) العجز بقى معتمد', sh1);

  // (ب) نقلة بدون فاتورة ⇒ الاعتماد يترفض برسالة واضحة، مفيش إشعار، والعجز مايفضلش عالق «معتمد»
  const r2 = await approve('SH-G2', { c_amount: 500, s_amount: 0, note: 'عجز بضاعة' });
  ok(r2.status === 400, '(ب) اعتماد عجز على نقلة مش مفوترة مرفوض (400)', { status: r2.status, body: String(r2.body).slice(0, 220) });
  const msg = String(r2.body || '');
  ok(msg.indexOf('مفوترة') >= 0 && msg.indexOf('الفاتورة') >= 0, '(ب) الرسالة بتقول السبب (النقلة مش مفوترة — اطلع الفاتورة الأول)', msg.slice(0, 200));
  const cn2 = D.db.prepare("SELECT code FROM credit_notes WHERE op_code='OP-G2'").get();
  ok(!cn2, '(ب) مفيش إشعار دائن اتعمل', cn2);
  const sh2 = D.db.prepare("SELECT status,c_amount FROM shortages WHERE code='SH-G2'").get();
  ok(sh2 && sh2.status === 'بانتظار القرار' && sh2.c_amount == null, '(ب) العجز رجع «بانتظار القرار» بمبلغ فاضي (مفيش حالة عالقة)', sh2);

  // (ج) بعد ما النقلة اتفوترت، نفس الاعتماد بيعدي
  H.ins('invoices', { op_code: 'OP-G2', invoice_no: 'INV-G2', party_code: 'CL-G', issue_date: '2026-12-21', created_at: '2026-12-21T09:00:00Z',
    subtotal: 10000, vat_rate: 0.14, vat_amount: 1400, total: 11400, status: 'صادرة', currency: 'جنيه' });
  const r3 = await approve('SH-G2', { c_amount: 500, s_amount: 0, note: 'عجز بضاعة' });
  ok(r3.status === 200, '(ج) بعد إصدار الفاتورة الاعتماد يعدي (200)', { status: r3.status, body: String(r3.body).slice(0, 200) });
  const cn3 = D.db.prepare("SELECT subtotal,total FROM credit_notes WHERE op_code='OP-G2'").get();
  ok(cn3 && Math.abs(+cn3.total - 570) < 0.01, '(ج) الإشعار اتعمل ٥٧٠', cn3);

  console.log('\n' + (fails ? '✗ فشل ' + fails : 'SHORTAGE-APPROVE-NEEDS-CREDITNOTE: كل الفحوص نجحت'));
  H.done(null, { pass: 9 - fails });
  process.exit(fails ? 1 : 0);
})();
