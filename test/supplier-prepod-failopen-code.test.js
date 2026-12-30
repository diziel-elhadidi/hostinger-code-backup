'use strict';
// ============================================================================
// PREPOD-FAILOPEN — فشل فحص إثبات التسليم = الصرف موقوف (مش مفتوح)
//   prepodgate.check بترمي؟ لأ — بترجّع blocked:true + سبب + سطر تدقيق
//   supplier_prepod_gate_error. والاستثناء (مالك المال + سبب ≥ ٥ حروف في
//   spay_prepod_override) لسه شغال.
//   node test/prepod-gate-fail-closed.test.js
// ============================================================================
const H = require('./_evharness').boot('prepodfc');

const PAYM = 'نقدي';

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.ins('parties', { code: 'SP-FC', name: 'مورد فحص', type: 'مورد', kind: 'supplier', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000881' });
  H.ins('parties', { code: 'CL-FC', name: 'عميل فحص', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000882' });
  H.ins('trucks', { code: 'TR-FC', plate: 'FC-9', supplier: 'SP-FC', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-FC', client: 'CL-FC', status: 'تم الاتفاق', approval: 'معتمد', date: today, price: 9000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط' });
  H.ins('operations', { code: 'OP-FC', offer: 'OF-FC', truck: 'TR-FC', supplier: 'SP-FC', status: 'تم التسليم', approval: 'معتمد', start_date: today, tons: 5, c_rate: 9000, client_price: 9000, supplier_price: 7000, currency: 'EGP', c_currency: 'EGP', s_currency: 'EGP', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }

  // نكسر الفحص نفسه: collect.supplierPayBlock بترمي
  const COL = require('../collect');
  const real = COL.supplierPayBlock;
  COL.supplierPayBlock = function () { throw new Error('boom: فحص إثبات التسليم وقع'); };

  const uOps = H.user('qa-pf', 'accountant', { email_verified: 1 });
  const ckOps = H.sess(uOps);
  const pay = (ck, extra) => H.call('POST', '/api/ledger', { cookie: ck, body: Object.assign({ type: 'سداد لمورد', party: 'SP-FC', operation: 'OP-FC', net: 1000, currency: 'EGP', method: PAYM, date: today }, extra || {}) });

  const r1 = await pay(ckOps);
  H.ok(r1.status === 400, 'SUPPLIER-PREPOD-FAILOPEN: ' + '١) الفحص وقع ⇒ الصرف مرفوض (مش ٢٠٠)', r1.status + ' ' + String((r1.json && r1.json.error) || r1.body || '').slice(0, 200));
  H.ok(/إثبات التسليم|موقوف/.test(String((r1.json && r1.json.error) || '')), 'SUPPLIER-PREPOD-FAILOPEN: ' + '١ب) الرفض بيقول السبب (إثبات التسليم)', String((r1.json && r1.json.error) || '').slice(0, 160));
  const nRows = () => H.db.prepare("SELECT COUNT(*) c FROM ledger WHERE type='سداد لمورد' AND operation='OP-FC'").get().c;
  H.ok(nRows() === 0, 'SUPPLIER-PREPOD-FAILOPEN: ' + '١ج) مفيش صف سداد اتكتب في الدفتر', nRows());
  const aud = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='supplier_prepod_gate_error'").get().c;
  H.ok(aud >= 1, 'SUPPLIER-PREPOD-FAILOPEN: ' + '١د) سطر تدقيق supplier_prepod_gate_error اتسجل', aud);

  // الاستثناء: مالك المال + سبب مكتوب ⇒ يعدي
  const uBoss = H.user('qa-boss', 'admin', { email_verified: 1 });
  const ckBoss = H.sess(uBoss);
  const r2 = await pay(ckBoss, { spay_prepod_override: 'صرف استثنائي — الفحص وقع والملف عند المورد' });
  H.ok(r2.status === 200, 'SUPPLIER-PREPOD-FAILOPEN: ' + '٢) استثناء بسبب مكتوب من الإدارة ⇒ ٢٠٠ (المسار لسه شغال)', r2.status + ' ' + String((r2.json && r2.json.error) || r2.body || '').slice(0, 200));
  COL.supplierPayBlock = real;
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
