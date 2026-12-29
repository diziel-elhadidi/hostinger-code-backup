'use strict';
// DBOL-4-COPIES — النسخ الأربع موجودة كل واحدة بكودها المميز
const N = require('./_named')('DBOL-4-COPIES');
const BOL = require('../bol');
const SNAP = { P: { shipper: { name: 'شركة العميل', code: 'CD-X', address: 'القاهرة', tax: '123', contact: 'أحمد', phone: '0100' } }, R: { from: 'القاهرة', to: 'أسيوط' }, T: { truck: 'TR-1' }, CG: { type: 'حديد', count: '١', weight: '٢٠' }, DL: {}, M: { offer_code: 'OFF-1', transport_value: 10000, client_base: 10000, client_total: 11400, vat_registered: true, vat_recorded: 1400, vat_rate: 0.14, C: 9000, supplier_total: 9000, nawlon: 10309, admin3: 309, margin: 400 }, det: null };
const ROW = { bol_no: 'DZL-2026-000164', op_code: 'OP-1', version: 1, status: 'valid', verify_code: 'VC1', snapshot: SNAP, signatures: [] };
const html = (copy) => BOL.printHtml(ROW, copy, { gate: false, lawyer_draft: true, broker_reg_ready: true, vat_base_ready: true, fontPath: '/fonts' });

(async () => {

  const C = BOL.BOL_COPIES || {};
  for (const k of ['client', 'carrier', 'agent', 'diesel']) {
    N.ok(!!C[k], 'النسخة «' + k + '» معرّفة', JSON.stringify(Object.keys(C)));
    N.ok(!!C[k] && !!C[k].doc, 'ولها كود مستند خاص (' + k + ')', JSON.stringify(C[k] && C[k].doc));
  }
  const docs = ['client', 'carrier', 'agent', 'diesel'].map((k) => C[k] && C[k].doc);
  N.ok(new Set(docs).size === 4, 'الأكواد الأربعة مختلفة عن بعض', JSON.stringify(docs));
  for (const k of ['client', 'carrier', 'agent', 'diesel']) {
    let ok = true, err = '';
    try { const h = html(k); ok = /<html/i.test(h) && h.length > 2000; } catch (e) { ok = false; err = String(e && e.message); }
    N.ok(ok, 'نسخة «' + k + '» بتتطبع فعلاً (مش 500)', err);
  }

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
