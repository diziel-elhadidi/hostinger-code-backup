'use strict';
// ============================================================================
// EASYCASH-FEE-NOT-ON-CLIENT — الرسم على العميل + خيار التحويل البنكي بدون رسوم.
//   قرار محمد ٢٥ ديسمبر: العميل يشوف الخيارين قبل ما يختار:
//     إيزي كاش: المستحق + الرسم كسطر منفصل · تحويل بنكي: المستحق بدون رسوم.
//   مثال: مستحق ١٠٠٠ ونسبة رسم ١٪ ⇒ إيزي كاش ١٠١٠ (منهم ١٠ رسم) · تحويل بنكي ١٠٠٠ بدون رسوم.
//   (إجمالي البوليصة ١٠٠٠٠ ⇒ الدفعة الأولى ١٠٪ = ١٠٠٠)
//   الرسم بيتحسب وقت العرض/إنشاء اللينك بس — مفيش تغيير في أي مبلغ أو دفعة مخزّنة.
//   node test/easycash-fee-pay-options.test.js
// ============================================================================
const H = require('./_evharness').boot('ekfeeopt');
const D = H.D, ins = H.ins, now = D.now();
const PL = require('../paylink');
ins('parties', { code: 'CL-FO', type: 'عميل مباشر', name: 'عميل الدفع', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
ins('offers', { code: 'OF-FO', date: '2026-12-01', client: 'CL-FO', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 10000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now, is_test: 0 });
ins('operations', { code: 'OP-FO', offer: 'OF-FO', status: 'تم التسليم', start_date: '2026-12-02', truck: 'TR-FO', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
ins('bols', { bol_no: 'BL-FO-1', seal_no: 'SEAL-1', verify_code: 'AAAA-BBBB', op_code: 'OP-FO', snapshot: JSON.stringify({ money: { client_prevat: 10000 } }), status: 'valid', lawyer_draft: 0, issued_by: 'u-test', issued_at: now, is_test: 0 });
ins('bank_accounts', { code: 'BANK-1', label: 'الحساب الجاري', bank: 'بنك مصر', account_no: '1234567890', iban: 'EG380019000500000000263180002', currency: 'جنيه', active: 1, is_test: 0, created_at: now });
// حساب موقوف وحساب اختبار: الاتنين مش لازم يظهروا للعميل في خيار التحويل البنكي (قرار محمد ٢٥ ديسمبر)
ins('bank_accounts', { code: 'BANK-2', label: 'حساب موقوف', bank: 'بنك القاهرة', account_no: '999000111', iban: 'EG000000000000000000000000000002', currency: 'جنيه', active: 0, is_test: 0, created_at: now });
ins('bank_accounts', { code: 'BANK-3', label: 'حساب اختبار', bank: 'بنك الاختبار', account_no: '888000222', iban: 'EG000000000000000000000000000003', currency: 'جنيه', active: 1, is_test: 1, created_at: now });
const uid = H.user('u-cl-fo', 'portal', { party: 'CL-FO', perms: JSON.stringify({ accounts: true, map: true }) });
const ck = H.sess(uid);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  D.setSetting('easykash_fee_pct', 1, 'test'); try { D.bump(); } catch (e) { } await wait(1100);
  H.ok(PL.feeFor(1000) === 10, 'EASYCASH-FEE-NOT-ON-CLIENT: نسبة ١٪ على ١٠٠٠ = ١٠', PL.feeFor(1000));
  const r = await H.call('GET', '/api/portal/dues', { cookie: ck });
  H.ok(r.status === 200 && r.json && Array.isArray(r.json.dues) && r.json.dues.length === 1, 'EASYCASH-FEE-NOT-ON-CLIENT: مستحقات العميل وصلت', r.status + ' ' + String(r.body).slice(0, 200));
  const due = (r.json && r.json.dues && r.json.dues[0]) || {};
  H.ok(due.next && due.next.due === 1000, 'EASYCASH-FEE-NOT-ON-CLIENT: المستحق ١٠٠٠', JSON.stringify(due.next && { due: due.next.due }));
  H.ok(due.next && due.next.fee === 10 && due.next.total === 1010, 'EASYCASH-FEE-NOT-ON-CLIENT: إيزي كاش ١٠١٠ (منهم ١٠ رسم)', JSON.stringify(due.next && { fee: due.next.fee, total: due.next.total }));
  const opts = due.pay_options || [];
  const ek = opts.find(o => o.k === 'easykash'), bank = opts.find(o => o.k === 'bank');
  H.ok(ek && ek.fee === 10 && ek.total === 1010, 'EASYCASH-FEE-NOT-ON-CLIENT: خيار إيزي كاش بيوري الرسم قبل الدفع', JSON.stringify(ek));
  H.ok(bank && bank.fee === 0 && bank.total === 1000 && bank.no_fee === true, 'EASYCASH-FEE-NOT-ON-CLIENT: التحويل البنكي ١٠٠٠ بدون رسوم', JSON.stringify(bank));
  H.ok((due.bank_accounts || []).length === 1 && due.bank_accounts[0].iban === 'EG380019000500000000263180002', 'EASYCASH-FEE-NOT-ON-CLIENT: بيانات الحساب البنكي ظاهرة في نفس الشاشة — والنشط بس (الموقوف والاختبار مش ظاهرين)', JSON.stringify(due.bank_accounts));
  D.setSetting('easykash_fee_pct', 0, 'test'); try { D.bump(); } catch (e) { } await wait(1100);
  const r0 = await H.call('GET', '/api/portal/dues', { cookie: ck });
  const d0 = (r0.json && r0.json.dues && r0.json.dues[0]) || {};
  H.ok(d0.next && d0.next.fee === 0 && d0.next.total === 1000, 'EASYCASH-FEE-NOT-ON-CLIENT: نسبة صفر = مفيش رسم (الافتراضي)', JSON.stringify(d0.next && { fee: d0.next.fee, total: d0.next.total }));
  H.done('إيزي كاش بالرسم وتحويل بنكي بدون رسوم — الخيارين قبل الدفع');
})().catch((e) => { console.error(e); process.exit(1); });
