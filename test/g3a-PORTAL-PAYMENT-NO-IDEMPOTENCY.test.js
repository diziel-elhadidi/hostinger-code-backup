'use strict';
// PORTAL-PAYMENT-NO-IDEMPOTENCY — دفع العميل من البوابة بمفتاح تكرار: إعادة المحاولة بعد timeout
// مش بتسجل دفعة تانية، وبترجع نفس الرد.
const N = require('./_named')('PORTAL-PAYMENT-NO-IDEMPOTENCY');
const H = require('./_evharness').boot('g3a-payidem');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
(async () => {
  H.ins('parties', { code: 'CD-PY', name: 'عميل الدفع', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('py_client', 'portal', { party: 'CD-PY', perms: JSON.stringify({ owner: true }) }));
  const body = { amount: 1500, method: 'تحويل بنكي', name: 'receipt.png', data: PNG };
  const H1 = { headers: { 'idempotency-key': 'g3a-pay-1' } };
  const a = await H.call('POST', '/api/portal/payments', { cookie: ck, body, headers: H1.headers });
  const b = await H.call('POST', '/api/portal/payments', { cookie: ck, body, headers: H1.headers });
  N.ok(a.status === 200 && !!(a.json && a.json.id), 'الدفعة الأولى اتسجلت', a.status + ' ' + a.body.slice(0, 160));
  N.ok(b.status === 200 && b.json && b.json.idempotent_replay === true, 'إعادة نفس المفتاح = نفس الرد (replay) مش دفعة جديدة', b.status + ' ' + b.body.slice(0, 160));
  N.ok(!!(a.json && b.json && a.json.id === b.json.id), 'نفس رقم الإيصال في الردين', [a.json && a.json.id, b.json && b.json.id]);
  const n = H.D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='parties' AND ref_code='CD-PY'").get().c;
  N.ok(n === 1, 'مرفق واحد بس اتخزن (مش اتنين)', n);
  const c = await H.call('POST', '/api/portal/payments', { cookie: ck, body, headers: { 'idempotency-key': 'g3a-pay-2' } });
  N.ok(c.status === 200 && c.json && c.json.id !== (a.json && a.json.id), 'مفتاح تاني = دفعة تانية (المفتاح هو اللي بيمنع التكرار)', c.status);
  N.done();
})();
