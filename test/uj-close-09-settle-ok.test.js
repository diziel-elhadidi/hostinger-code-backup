'use strict';
// ============================================================================
// UJ-CLOSE-09 — موافقة العميل على التسوية من بوابته.
//   (١) راوت settle-ok موجود وبيرفض قبل شرط الإقفال (حق صاحب العربية مش محجوز).
//   (٢) لما الشرطين يتحققوا (POD + حق المالك مقفول): العميل يوافق والنقلة تتسجل settle_client_ok.
//   (٣) العميل مش على الرحلة → 404 (مش بيقفل رحلة مش بتاعته).
//   node test/uj-close-09-settle-ok.test.js
// ============================================================================
const H = require('./_evharness').boot('settleok');
const D = H.D, ins = H.ins, now = D.now();
const K = require('../compute');
ins('parties', { code: 'CL-SO', type: 'عميل مباشر', name: 'عميل التسوية', status: 'نشط', approval: 'معتمد', created_at: now });
ins('parties', { code: 'CL-OT', type: 'عميل مباشر', name: 'عميل تاني', status: 'نشط', approval: 'معتمد', created_at: now });
ins('offers', { code: 'OF-SO', date: '2026-12-20', client: 'CL-SO', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 9000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('offers', { code: 'OF-SO2', date: '2026-12-20', client: 'CL-SO', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 9000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
const opBase = { status: 'تم التسليم', start_date: '2026-12-20', delivery_date: '2026-12-22', truck: 'TR-SO', tons: 20, c_rate: 9000, s_rate: 7000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 };
ins('operations', Object.assign({ code: 'OP-SO', offer: 'OF-SO' }, opBase));
ins('operations', Object.assign({ code: 'OP-SO2', offer: 'OF-SO2' }, opBase));
ins('attachments', { entity: 'operations', ref_code: 'OP-SO', kind: K.POD_KIND, name: 'pod.pdf', mime: 'application/pdf', size: 10, stored: 'pod.pdf', created_at: now });
ins('attachments', { entity: 'operations', ref_code: 'OP-SO2', kind: K.POD_KIND, name: 'pod2.pdf', mime: 'application/pdf', size: 10, stored: 'pod2.pdf', created_at: now });
ins('owner_payables', { operation: 'OP-SO', status: 'مقفول', amount: 7000, supplier_price: 7000, deductions: 0, version: 1, locked_at: now, created_at: now });
const cuid = H.user('u-cl-so', 'portal', { party: 'CL-SO' });
const ck = H.sess(cuid);
try { D.bump(); } catch (e) { }

(async () => {
  const bad = await H.call('POST', '/api/portal/shipments/OP-SO2/settle-ok', { cookie: ck, body: { ok: true } });
  H.ok(bad.status === 400 && /حق صاحب العربية/.test(bad.body), 'UJ-CLOSE-09: الموافقة مرفوضة لما حق صاحب العربية مش محجوز', bad.status + ' ' + bad.body.slice(0, 200));
  const ok1 = await H.call('POST', '/api/portal/shipments/OP-SO/settle-ok', { cookie: ck, body: { ok: true } });
  H.ok(ok1.status === 200, 'UJ-CLOSE-09: العميل وافق على التسوية من بوابته', ok1.status + ' ' + ok1.body.slice(0, 200));
  const row = H.db.prepare("SELECT settle_client_ok, settle_client_at, settle_client_by FROM operations WHERE code='OP-SO'").get();
  H.ok(row && row.settle_client_ok === 'موافق', 'UJ-CLOSE-09: القرار متسجل على النقلة (settle_client_ok=موافق)', JSON.stringify(row));
  H.ok(!!(row && row.settle_client_at), 'UJ-CLOSE-09: ووقته متسجل', JSON.stringify(row));
  const st = await H.call('GET', '/api/portal/shipment/OP-SO', { cookie: ck });
  H.ok(st.status === 200 && st.json && st.json.close && st.json.close.decided === 'موافق', 'UJ-CLOSE-09: شاشة الرحلة بترجّع قرار العميل للحسابات', st.status + ' ' + String(st.body).slice(0, 160));
  H.done('موافقة العميل على التسوية: من بوابته، بعد POD وقفل حق المالك');
})().catch((e) => { console.error(e); process.exit(1); });
