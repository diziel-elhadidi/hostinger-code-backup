'use strict';
// ============================================================================
// CUSTODY-ACK-SCREEN + DRIVER-CUSTODY-ACK-MISSING — إقرار العهدة المزدوج من الطرفين.
//   (١) قبل إقرار العميل: بوابة العهدة مقفولة (السواق مش بيتحرك من التحميل).
//   (٢) العميل بيقر بدفع العهدة من بوابة العميل (الراوت اللي كان من غير واجهة).
//   (٣) الإقرار بيتسجل في السجلين: custody_acks (اللي البوابة بتقراه) و custodyack.
//   (٤) بعد إقرار السواق كمان: البوابة بتفتح — السواق يقدر يحرّك النقلة.
//   node test/custody-ack-screen.test.js
// ============================================================================
const H = require('./_evharness').boot('custodyack');
const D = H.D, ins = H.ins, now = D.now();
ins('parties', { code: 'CL-CA', type: 'عميل مباشر', name: 'عميل العهدة', status: 'نشط', approval: 'معتمد', created_at: now });
ins('offers', { code: 'OF-CA', date: '2026-12-20', client: 'CL-CA', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', price: 9000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-CA', offer: 'OF-CA', status: 'تم التحميل', start_date: '2026-12-21', truck: 'TR-CA', driver: 'DR-CA', tons: 20, c_rate: 9000, s_rate: 7000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0, has_custody: 'نعم', load_arrived_at: '2026-12-21T08:00:00Z' });
ins('custody', { operation: 'OP-CA', amount: 5000, method: 'نقدي', side: 'العميل والمورد', review: 'معتمد', date: '2026-12-21', custody_place: 'مخزن القاهرة', custody_at: '2026-12-21T08:00:00Z' });
const cuid = H.user('u-cl-ca', 'portal', { party: 'CL-CA' });
const ck = H.sess(cuid);
const drid = H.user('u-dr-ca', 'driver', {});
ins('drivers', { code: 'DR-CA', name: 'سواق العهدة', user_id: drid, active: 1 });
try { D.bump(); } catch (e) { }
const CF = require('../custodyflow'), CA = require('../custodyack');

(async () => {
  const g0 = CF.gate('OP-CA');
  H.ok(g0.ok === false, 'CUSTODY-ACK-SCREEN: البوابة مقفولة قبل إقرار العميل', JSON.stringify(g0.blocked));

  const r = await H.call('POST', '/api/portal/ops/OP-CA/custody-ack', { cookie: ck, body: { note: 'دفعت العهدة كاش', signer_kind: 'client' } });
  H.ok(r.status === 200, 'CUSTODY-ACK-SCREEN: إقرار العميل اتسجل من بوابة العميل', r.status + ' ' + r.body.slice(0, 240));

  const ackRow = H.db.prepare("SELECT * FROM custody_acks WHERE operation='OP-CA' AND party='client'").get();
  // الوكيل التاني لقي إن driver.js:232 بيقرا operations.custody_client_ack — لازم الإقرار يوصل هناك كمان
  { const _o = H.db.prepare("SELECT custody_client_ack FROM operations WHERE code='OP-CA'").get() || {};
    H.ok(!!_o.custody_client_ack, 'CUSTODY-ACK-SCREEN: الإقرار اتكتب كمان في operations.custody_client_ack (اللي بوابة السواق بتقراه)', _o.custody_client_ack); }
  H.ok(!!ackRow, 'CUSTODY-ACK-SCREEN: الإقرار في custody_acks — السجل اللي بوابة التحرك بتقراه');
  const opRow = H.db.prepare("SELECT * FROM operations WHERE code='OP-CA'").get();
  H.ok(!!opRow.custody_client_ack, 'CUSTODY-ACK-SCREEN: ونفس الإقرار في custodyack (custody_client_ack) — السجلين متطابقين');

  const gMid = CF.gate('OP-CA');
  H.ok(gMid.ok === false, 'DRIVER-CUSTODY-ACK-MISSING: إقرار العميل لوحده مش كفاية — مستني إقرار السواق', JSON.stringify(gMid.blocked));

  CF.recordDriverAck('OP-CA', { stage: 'بعد التحميل', note: null });
  // إقرار السواق بقى بيتطلب نسخة النص وبصمتها (custodyack.js:42) — نفس اللي الشاشة بتبعته
  CA.driverAck({ op: 'OP-CA', text_version: CA.ACK_TEXT_VERSION, text_hash: CA.ackTextHash(), user: { username: 'u-dr-ca', role: 'driver', id: drid, name: 'سواق العهدة' } });
  CF.sync('OP-CA');
  const g1 = CF.gate('OP-CA');
  H.ok(g1.ok === true, 'DRIVER-CUSTODY-ACK-MISSING: بعد إقرار الطرفين البوابة اتفتحت — السواق يقدر يحرّك النقلة', JSON.stringify(g1.blocked));
  H.ok(CA.bothOk(H.db.prepare("SELECT * FROM operations WHERE code='OP-CA'").get()) === true, 'DRIVER-CUSTODY-ACK-MISSING: الإقرار المزدوج (custodyack) مكتمل من الطرفين');
  H.done('إقرار العهدة: العميل بيكتبه من بوابته، والسواق بيتحرك بعد إقرار الطرفين');
})().catch((e) => { console.error(e); process.exit(1); });
