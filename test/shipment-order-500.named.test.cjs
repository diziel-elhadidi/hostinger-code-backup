'use strict';
// SHIPMENT-ORDER-500: طلب الشحنة من البوابة لما حارس الفواتير يرفض أو يقع = رد مفهوم (4xx) مش 500.
const N = require('./_named')('SHIPMENT-ORDER-500');
const H = require('./_evharness').boot('named-ship');
(async () => {
  H.ins('parties', { code: 'CD-O1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  // ٢٦ ديسمبر ٢٠٢٦: الشركة بقت محتاجة السجل التجاري + البطاقة الضريبية (ff3e97de) — من غيرهم بوابة المستندات بترد قبل حارس التحصيل
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CD-O1', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.ins('invoices', { invoice_no: 'INV-O1', party_code: 'CD-O1', party_name: 'عميل', issue_date: '2026-05-01', due_date: '2026-05-15', total: 500000, currency: 'EGP', status: 'صادرة', created_at: H.D.now() });
  H.D.setSetting('collect', { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 1 }, 'test');
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('o_client', 'portal', { party: 'CD-O1', perms: JSON.stringify({ owner: true }) }));
  // بوابة قبول السعر الاسترشادي بتسبق حارس التحصيل — الطلب لازم يعدّيها عشان نوصل للسبب اللي بنقيسه.
  const body = { from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price_accepted: true };
  const order = () => H.call('POST', '/api/portal/requests', { cookie: ck, body });
  const a = await order();
  N.ok(a.status === 400 && /موقوفة/.test(a.body), 'عميل متأخر: 400 بالسبب', a.status + ' ' + a.body.slice(0, 160));
  H.D.db.exec('ALTER TABLE invoices RENAME TO invoices_gone');
  const b = await order();
  N.ok(b.status >= 400 && b.status < 500, 'قراءة الفواتير وقعت: رفض 4xx مش 500', b.status + ' ' + b.body.slice(0, 160));
  N.done();
})();
