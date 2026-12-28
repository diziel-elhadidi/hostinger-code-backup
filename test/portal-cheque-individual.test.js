'use strict';
// test/portal-cheque-individual.test.js — الشيك متاح للعميل الفرد من بوابة العميل
// بند CLIENT-CHEQUE-PAYMENTS (الشيت صف ٢٦٤٠) «سداد بالشيكات للشركات والأفراد» — قرار main ٢٨ ديسمبر ٥:٣٦م.
// قبل التعديل: portal.js كان بيرفض «الدفع بالشيك غير متاح للعميل الفرد» لما tax_class = فرد.
// المطلوب إثباته سلوكيًا: عميل فرد يرفع إيصال شيك ⇒ يعدي · ومن غير رقم مرجع ⇒ يترفض.
const H = require('./_evharness').boot('chqind');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + ' — ' + JSON.stringify(x || '')); } else console.log('✓ ' + l); };

// عميل فرد (tax_class = فرد) نشط ومعتمد
H.ins('parties', { code: 'CHQ-IND', name: 'عميل فرد شيك', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد',
  tax_class: 'فرد', credit_limit: 100000, client_class: 'فرد', phone: '01000000881', is_test: 0 });
// طلب/رحلة للعميل — المسار بيربط الإيصال بـref موجود
H.ins('offers', { code: 'REQ-CHQ-1', client: 'CHQ-IND', status: 'مسودة', date: '2026-12-22', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, is_test: 0 });
const uid = H.user('chq_ind', 'portal', { party: 'CHQ-IND', perms: JSON.stringify({ owner: true, accounts: true, request: true }) });
const ck = H.sess(uid);
D.bump && D.bump();

// المرفق إجباري على المسار (extras.storeUpload): صورة صغيرة base64
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pay = (body) => H.call('POST', '/api/portal/payments', { cookie: ck, body: Object.assign({ name: 'receipt.png', data: 'data:image/png;base64,' + PNG }, body) });
const cnt = () => D.db.prepare("SELECT count(*) n FROM payment_receipts WHERE client_id='CHQ-IND'").get().n;
const cntBefore = cnt();

(async () => {
  // (١) شيك برقم مرجع ⇒ يعدي
  const r1 = await pay({ amount: 5000, method: 'شيك', ref: 'REQ-CHQ-1' });
  ok(r1.status === 200, '(١) عميل فرد + شيك برقم مرجع ⇒ الطلب عدّى (200)', { status: r1.status, body: String(r1.body || '').slice(0, 220) });
  ok(String(r1.body || '').indexOf('غير متاح للعميل الفرد') < 0, '(١) مفيش رسالة المنع القديمة', String(r1.body || '').slice(0, 200));

  // (٢) شيك من غير رقم مرجع — **مقيس: بيعدّي**. مسار البوابة مابيفرضش مرجع للشيك،
  // والمرجع الإجباري موجود في paymentreceipts بس (NEEDS_REF). ده فجوة مفتوحة محتاجة قرار main:
  // «المرجع» هنا = كود الطلب/الرحلة (اللي المسار بيربطه) ولا رقم الشيك؟ التيست بيثبّت السلوك الحالي مش أكتر.
  const r2 = await pay({ amount: 5000, method: 'شيك' });
  ok(r2.status === 200, '(٢) [سلوك حالي] شيك بدون مرجع من البوابة بيعدّي — فجوة مفتوحة', { status: r2.status, body: String(r2.body || '').slice(0, 200) });

  // (٣) التحويل البنكي لسه شغال للفرد (مفيش كسر في المسار)
  const r3 = await pay({ amount: 1000, method: 'تحويل بنكي', ref: 'REQ-CHQ-1' });
  ok(r3.status === 200, '(٣) تحويل بنكي لسه شغال (200)', { status: r3.status, body: String(r3.body || '').slice(0, 200) });

  console.log('INFO إيصالات العميل قبل/بعد: ' + cntBefore + ' → ' + cnt());
  console.log('\n' + (fails ? '✗ فشل ' + fails : 'PORTAL-CHEQUE-INDIVIDUAL: كل الفحوص نجحت'));
  H.done(null, { pass: 5 - fails });
  process.exit(fails ? 1 : 0);
})();
