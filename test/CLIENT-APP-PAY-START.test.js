'use strict';
// CLIENT-APP-PAY-START — بدء الدفع من تطبيق العميل: السيرفر هو اللي بيحسب المبلغ ويفرض السقف.
// اللي بيتحقق هنا (كله من غير أي نداء لمزوّد دفع خارجي):
//   · الدفع مقفول على النظام ⇒ ٤٠٠ برسالة مفهومة
//   · بوليصة مش على حساب العميل ⇒ ٤٠٠ «البوليصة غير موجودة على حسابك»
//   · مبلغ صفر أو سالب ⇒ ٤٠٠
//   · مبلغ أكبر من المتبقي ⇒ ٤٠٠ وبيرجّع المتبقي في الرسالة
//   · ملاحظة: مسار الإنشاء الفعلي (paylink.create) مش بيتنادى هنا — بند خارجي.
const N = require('./_named')('CLIENT-APP-PAY-START');
const H = require('./_evharness').boot('paystart');
const PARTY = 'CD-PAY1';
H.ins('parties', { code: PARTY, name: 'شركة دفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 500000, client_class: 'شركة' });
H.ins('offers', { code: 'ORD-PAY-1', client: PARTY, status: 'تم الاتفاق', from_place: 'القاهرة', to_place: 'أسيوط', date: H.D.todayISO ? H.D.todayISO() : '2026-12-29' });
H.ins('operations', { code: 'OP-PAY-1', offer: 'ORD-PAY-1', client: PARTY, status: 'تم التسليم' });
H.ins('bols', { bol_no: 'BOL-PAY-1', seal_no: 'SEAL-PAY-1', verify_code: 'VCODE-PAY-1', issued_by: 'test', issued_at: '2026-12-29 10:00', op_code: 'OP-PAY-1', status: 'valid', version: 1, snapshot: JSON.stringify({ money: { client_prevat: 10000 } }) });
const CK = H.sess(H.user('u_pay_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, accounts: true }) }));
H.D.bump();

(async () => {
  // الدفع مقفول
  let r = await H.call('POST', '/api/portal/pay/start', { cookie: CK, body: { bol_no: 'BOL-PAY-1', amount: 1000 } });
  N.ok(r.status === 400 && /غير مفعّل/.test(String(r.body)), 'الدفع مقفول على النظام ⇒ ٤٠٠ ورسالة مفهومة', r.status + ' ' + String(r.body).slice(0, 160));

  // نفتح الدفع ونكمل الفحوصات
  H.D.setSetting('client_pay_enabled', true);
  H.D.bump();

  r = await H.call('POST', '/api/portal/pay/start', { cookie: CK, body: { bol_no: 'BOL-NOT-MINE', amount: 1000 } });
  N.ok(r.status === 400 && /غير موجودة على حسابك/.test(String(r.body)), 'بوليصة مش على حساب العميل ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 160));

  r = await H.call('POST', '/api/portal/pay/start', { cookie: CK, body: { bol_no: 'BOL-PAY-1', amount: 0 } });
  N.ok(r.status === 400 && /أكبر من صفر/.test(String(r.body)), 'مبلغ صفر ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 160));

  r = await H.call('POST', '/api/portal/pay/start', { cookie: CK, body: { bol_no: 'BOL-PAY-1', amount: -50 } });
  N.ok(r.status === 400 && /أكبر من صفر/.test(String(r.body)), 'مبلغ سالب ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 160));

  r = await H.call('POST', '/api/portal/pay/start', { cookie: CK, body: { bol_no: 'BOL-PAY-1', amount: 99999 } });
  N.ok(r.status === 400 && /المتبقي/.test(String(r.body)), 'مبلغ أكبر من المتبقي ⇒ ٤٠٠ وبيرجّع المتبقي', r.status + ' ' + String(r.body).slice(0, 200));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
