'use strict';
// BOL-RECEIVER-COPY-DUP-CODE — نسخة المستلم ليها كودها الخاص مش كود نسخة العميل
const N = require('./_named')('BOL-RECEIVER-COPY-DUP-CODE');
const BOL = require('../bol');
const SNAP = { P: { shipper: { name: 'شركة العميل', code: 'CD-X', address: 'القاهرة', tax: '123', contact: 'أحمد', phone: '0100' } }, R: { from: 'القاهرة', to: 'أسيوط' }, T: { truck: 'TR-1' }, CG: { type: 'حديد', count: '١', weight: '٢٠' }, DL: {}, M: { offer_code: 'OFF-1', transport_value: 10000, client_base: 10000, client_total: 11400, vat_registered: true, vat_recorded: 1400, vat_rate: 0.14, C: 9000, supplier_total: 9000, nawlon: 10309, admin3: 309, margin: 400 }, det: null };
const ROW = { bol_no: 'DZL-2026-000164', op_code: 'OP-1', version: 1, status: 'valid', verify_code: 'VC1', snapshot: SNAP, signatures: [] };
const html = (copy) => BOL.printHtml(ROW, copy, { gate: false, lawyer_draft: true, broker_reg_ready: true, vat_base_ready: true, fontPath: '/fonts' });

(async () => {

  const C = BOL.BOL_COPIES || {};
  N.ok(!!C.consignee, 'نسخة المستلم معرّفة', '');
  N.ok(C.consignee && C.consignee.doc !== C.client.doc, 'كود نسخة المستلم مختلف عن كود نسخة العميل', JSON.stringify({ receiver: C.consignee && C.consignee.doc, client: C.client && C.client.doc }));
  N.ok(C.consignee && C.consignee.doc === 'BOL-R-v1', 'وكودها BOL-R', String(C.consignee && C.consignee.doc));
  const r = html('consignee');
  N.ok(/نسخة المستلم/.test(r), 'وبتطبع باسمها', '');

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
