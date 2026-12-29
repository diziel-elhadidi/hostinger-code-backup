'use strict';
// BOL-COPIES-AGENT-STAFF — نسخة الوكيل ونسخة الستاف/ديزل بتشتغل بدل الـ500
const N = require('./_named')('BOL-COPIES-AGENT-STAFF');
const BOL = require('../bol');
const SNAP = { P: { shipper: { name: 'شركة العميل', code: 'CD-X', address: 'القاهرة', tax: '123', contact: 'أحمد', phone: '0100' } }, R: { from: 'القاهرة', to: 'أسيوط' }, T: { truck: 'TR-1' }, CG: { type: 'حديد', count: '١', weight: '٢٠' }, DL: {}, M: { offer_code: 'OFF-1', transport_value: 10000, client_base: 10000, client_total: 11400, vat_registered: true, vat_recorded: 1400, vat_rate: 0.14, C: 9000, supplier_total: 9000, nawlon: 10309, admin3: 309, margin: 400 }, det: null };
const ROW = { bol_no: 'DZL-2026-000164', op_code: 'OP-1', version: 1, status: 'valid', verify_code: 'VC1', snapshot: SNAP, signatures: [] };
const html = (copy) => BOL.printHtml(ROW, copy, { gate: false, lawyer_draft: true, broker_reg_ready: true, vat_base_ready: true, fontPath: '/fonts' });

(async () => {

  // الوكيل: بنود الناقل وأرقامه، ومن غير أجرة العميل
  const a = html('agent');
  N.ok(/نسخة الوكيل/.test(a), 'نسخة الوكيل معلّمة باسمها', a.length);
  N.ok(/مستحق الجهة المشغّلة/.test(a) && !/المطلوب من العميل/.test(a), 'وفيها مستحق الجهة المشغّلة بس', '');
  // ديزل (الستاف): كانت 500 — بقت تطبع
  const d = html('diesel');
  N.ok(/نسخة ديزل الداخلية/.test(d), 'نسخة ديزل الداخلية بتطبع', d.length);
  N.ok(!/المطلوب من العميل/.test(d) && !/قيمة النقل/.test(d), 'ومفيها أي حقل من أجرة العميل', '');
  // مسار الطباعة بيحوّل staff ⇒ diesel ويرفض الاسم الغريب برسالة مش 500
  const SRC = N.read('bol.js');
  N.ok(/staff: 'diesel'/.test(SRC), 'مسار الطباعة بيحوّل staff لنسخة ديزل', '');
  N.ok(/نسخة طباعة غير معروفة/.test(SRC), 'والاسم الغريب بيترفض برسالة 400', '');

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
