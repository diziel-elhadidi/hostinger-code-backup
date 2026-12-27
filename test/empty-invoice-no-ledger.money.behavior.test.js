'use strict';
// ============================================================================
// test/empty-invoice-no-ledger.money.behavior.test.js
// EMPTY-INVOICE-NO-LEDGER — دليل سلوكي من الراوت (مش فحص نص ولا وجود ملف)
//
// العيب: الفاتورة بتتحول لبنود من مكوّناتها. فاتورة بمكوّنات صفر بتطلع للعميل ومالهاش
// أثر في الدفتر، والفاتورة على سعر لسه «بانتظار الموافقة» كانت بتصدر وتقيد مستحق غير معتمد.
//
// الإصلاح (1ac37152): invoices.createFromOp / issueDraft بيرفضوا 400
// INVOICE_PRICE_NOT_APPROVED لما approve.isApproved(o) false.
//
// التيست بيكلم الراوت الحقيقي: POST /api/invoices/from-op بجلسة محاسب/أدمن.
//   (أ) نقلة سعرها «بانتظار الموافقة» ⇒ 400 + code=INVOICE_PRICE_NOT_APPROVED + مفيش صف فاتورة
//   (ب) ضابط: نفس النقلة معتمدة ⇒ 200 + صف فاتورة (السلوك السليم لازم يفضل شغال)
//   (ج) نقلة معتمدة بمبلغ صفر ⇒ 400 ومفيش صف فاتورة
// ============================================================================
const H = require('./_evharness').boot('emptyinv-money');
const D = H.D;

const now = D.now();
H.ins('parties', { code: 'CL-M1', type: 'عميل مباشر', name: 'عميل فاتورة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
H.ins('offers', { code: 'OF-M1', date: '2026-12-01', client: 'CL-M1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });

const opBase = {
  offer: 'OF-M1', client: 'CL-M1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04',
  tons: 20, c_cur: 'جنيه', calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, is_test: 0,
};
// (أ) سعر بانتظار الموافقة
H.ins('operations', Object.assign({}, opBase, { code: 'OP-M-PEND', c_rate: 10000, approval: 'بانتظار الموافقة' }));
// (ب) نفس النقلة معتمدة
H.ins('operations', Object.assign({}, opBase, { code: 'OP-M-OK', c_rate: 10000, approval: 'معتمد' }));
// (ج) معتمدة بمبلغ صفر
H.ins('operations', Object.assign({}, opBase, { code: 'OP-M-ZERO', c_rate: 0, approval: 'معتمد' }));

const admin = H.user('money_admin', 'admin');
const cookie = H.sess(admin);
const invOf = (code) => D.db.prepare('SELECT COUNT(*) n FROM invoices WHERE op_code=?').get(code).n;
// فيكستشر متأكد (تحذير ٢٧ ديسمبر): الصفوف موجودة فعلًا قبل أي قياس — كلها SQL مباشر على D.db مش D.insert
const fxCount = (t, w) => D.db.prepare('SELECT COUNT(*) n FROM ' + t + (w ? ' WHERE ' + w : '')).get().n;
H.ok(fxCount('operations') === 3, 'فيكستشر: ٣ نقلات موجودة في القاعدة', fxCount('operations'));
H.ok(fxCount('offers') === 1, 'فيكستشر: العرض موجود', fxCount('offers'));
H.ok(fxCount('parties') === 1, 'فيكستشر: العميل موجود', fxCount('parties'));
H.ok(fxCount('operations', "code='OP-M-PEND' AND approval='بانتظار الموافقة'") === 1, 'فيكستشر: النقلة المعلّقة معلّقة فعلًا', fxCount('operations', "code='OP-M-PEND'"));

(async () => {
  const a = await H.call('POST', '/api/invoices/from-op', { cookie, body: { op_code: 'OP-M-PEND' } });
  H.ok(a.status === 400, '(أ) فاتورة على سعر «بانتظار الموافقة» بترفض 400', a.status + ' · ' + String(a.body).slice(0, 200));
  H.ok(!!a.json && /بانتظار الموافقة|غير معتمد/.test(String(a.json.error || '')), '(أ) الرسالة بتقول إن السعر غير معتمد', a.json && String(a.json.error || '').slice(0, 160));
  H.ok(invOf('OP-M-PEND') === 0, '(أ) مفيش صف فاتورة اتكتب', invOf('OP-M-PEND'));

  const b = await H.call('POST', '/api/invoices/from-op', { cookie, body: { op_code: 'OP-M-OK' } });
  H.ok(b.status === 200, '(ب) ضابط: النقلة المعتمدة بتصدر فاتورة 200', b.status + ' · ' + String(b.body).slice(0, 200));
  H.ok(!!(b.json && b.json.invoice_no), '(ب) الرد فيه رقم فاتورة صادرة', b.json && JSON.stringify(b.json).slice(0, 160));

  const c = await H.call('POST', '/api/invoices/from-op', { cookie, body: { op_code: 'OP-M-ZERO' } });
  H.ok(c.status === 400, '(ج) فاتورة بمكوّنات صفر بترفض 400', c.status + ' · ' + String(c.body).slice(0, 200));
  H.ok(invOf('OP-M-ZERO') === 0, '(ج) مفيش صف فاتورة للنقلة الصفرية', invOf('OP-M-ZERO'));

  H.done();
})();
