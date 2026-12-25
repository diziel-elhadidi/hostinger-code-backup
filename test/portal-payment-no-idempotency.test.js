'use strict';
// ============================================================================
// PORTAL-PAYMENT-NO-IDEMPOTENCY — دفع العميل من البوابة بمفتاح تكرار.
//   (١) نفس Idempotency-Key مرتين (عميل أعاد بعد نت مقطوع) = صف واحد + نفس الرد، مش 409.
//   (٢) مفتاح جديد = دفعة جديدة (مش بنمنع الدفعة الحقيقية اللي بعدها).
//   (٣) نفس easykashRef في callback مكرر = دفعة واحدة (تأكيد الدفع مش بيتسجل مرتين).
//   node test/portal-payment-no-idempotency.test.js
// ============================================================================
const crypto = require('node:crypto');
const H = require('./_evharness').boot('payidem');
const D = H.D, ins = H.ins, now = D.now();
const CODE = 'CL-PI-01';
ins('parties', { code: CODE, type: 'عميل مباشر', name: 'عميل الدفعة', status: 'نشط', approval: 'معتمد', created_at: now });
const uid = H.user('u-pay-idem', 'portal', { party: CODE });
const cookie = H.sess(uid);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const BODY = { amount: 500, method: 'تحويل بنكي', note: 'إيصال تجريبي', name: 'receipt.png', data: PNG };
const KEY = 'pay-item-1';
const rows = () => H.db.prepare("SELECT id FROM attachments WHERE entity='parties' AND ref_code=?").all(CODE);

(async () => {
  const a = await H.call('POST', '/api/portal/payments', { cookie, headers: { 'idempotency-key': KEY }, body: BODY });
  H.ok(a.status === 200 && a.json && a.json.id, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: أول نداء ٢٠٠ وبيرجّع id', a.status + ' ' + a.body.slice(0, 160));
  const b = await H.call('POST', '/api/portal/payments', { cookie, headers: { 'idempotency-key': KEY }, body: BODY });
  H.ok(b.status === 200, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: الإعادة ٢٠٠ مش ٤٠٩', b.status + ' ' + b.body.slice(0, 160));
  H.ok(b.json && a.json && b.json.id === a.json.id, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: الإعادة بترجع نفس الصف', JSON.stringify(b.json));
  H.ok(b.json && b.json.idempotent_replay === true, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: الرد معلّم idempotent_replay', JSON.stringify(b.json));
  H.ok(rows().length === 1, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: صف واحد بس في القاعدة', rows().length);
  const c = await H.call('POST', '/api/portal/payments', { cookie, headers: { 'idempotency-key': KEY + '-b' }, body: BODY });
  H.ok(c.status === 200 && rows().length === 2, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: مفتاح جديد = دفعة تانية', c.status + ' rows=' + rows().length);

  // ---- (٣) callback إيزي كاش المكرر ----
  const EK = require('../easykash');
  const secret = 'item-secret';
  const payload = { ProductCode: 'PC1', Amount: 1000, ProductType: 'trip', PaymentMethod: 'card', status: 'PAID', customerReference: 'bol-77-balance', easykashRef: 'EK-REF-1', BuyerName: 'عميل' };
  payload.signatureHash = crypto.createHmac('sha512', secret).update(EK.callbackBaseString(payload)).digest('hex');
  const storeRows = [];
  const store = { has: (r) => storeRows.some(x => x.ref === r), insert: (r) => storeRows.push(r) };
  const r1 = EK.applyCallback({ payload, secret, expectedAmount: 1000, store });
  const r2 = EK.applyCallback({ payload, secret, expectedAmount: 1000, store });
  H.ok(r1 && r1.applied === true, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: أول callback اتطبق', JSON.stringify(r1 && { applied: r1.applied }));
  H.ok(r2 && r2.duplicate === true && r2.applied === false, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: نفس easykashRef تاني = مكرر ومش بيتكتب', JSON.stringify(r2));
  H.ok(storeRows.length === 1, 'PORTAL-PAYMENT-NO-IDEMPOTENCY: صف دفع واحد بس من الـcallbacks', storeRows.length);
  H.done('دفعة العميل من البوابة: مفتاح تكرار على الرفع وعلى تأكيد الدفع');
})().catch((e) => { console.error(e); process.exit(1); });
