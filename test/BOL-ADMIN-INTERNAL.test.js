'use strict';
// BOL-ADMIN-INTERNAL — سطر الإداري ٣٪ بيطبع في نسخة ديزل الداخلية بس
const N = require('./_named')('BOL-ADMIN-INTERNAL');
const BOL = require('../bol');
const SNAP = { parties: { shipper: { name: 'شركة العميل', code: 'CD-X', address: 'القاهرة', tax: '123', contact: 'أحمد', phone: '0100' } }, route: { from: 'القاهرة', to: 'أسيوط' }, truck: { truck: 'TR-1' }, cargo: { type: 'حديد', count: '١', weight: '٢٠' }, delivery: {}, money: { offer_code: 'OFF-1', transport_value: 10000, client_base: 10000, client_total: 11400, vat_registered: true, vat_recorded: 1400, vat_rate: 0.14, C: 9000, supplier_total: 9000, nawlon: 10309, admin3: 309, margin: 400 }, det: null };
const ROW = { bol_no: 'DZL-2026-000164', op_code: 'OP-1', version: 1, status: 'valid', verify_code: 'VC1', snapshot: SNAP, signatures: [] };
const html = (copy) => BOL.printHtml(ROW, copy, { gate: false, lawyer_draft: true, broker_reg_ready: true, vat_base_ready: true, fontPath: '/fonts' });

(async () => {

  const d = html('diesel');
  N.ok(/الإداري ٣٪/.test(d), 'نسخة ديزل فيها سطر «الإداري ٣٪»', '');
  N.ok(/(309|٣٠٩)/.test(d), 'والرقم نفسه (٣٠٩) مطبوع', '');
  const c = html('client');
  N.ok(!/الإداري ٣٪/.test(c) && !/(309|٣٠٩)/.test(c), 'ونسخة العميل مفيهاش البند الإداري ولا رقمه', '');
  const s = html('carrier');
  N.ok(!/الإداري ٣٪/.test(s), 'ونسخة الناقل كمان مفيهاش البند الإداري', '');

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
