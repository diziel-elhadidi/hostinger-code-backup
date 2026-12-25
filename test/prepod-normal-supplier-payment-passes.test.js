'use strict';
// ============================================================================
// PREPOD-NORMAL-PASS — السداد العادي لمورد لازم يعدّي (البوابة مش بتقفل الشغل الطبيعي)
//   الخطر الحقيقي: لو الفحص بيرمي في الحالة الطبيعية (نقلة قديمة بلا _po مثلاً)،
//   البوابة fail-closed هتقفل **كل** سداد مورد. التيست بيثبت العكس:
//   نقلة عليها إثبات تسليم ⇒ سداد المورد ٢٠٠ والصف اتكتب في الدفتر.
//   node test/prepod-normal-supplier-payment-passes.test.js
// ============================================================================
const H = require('./_evharness').boot('prepodok');

const PAYM = 'نقدي';

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.ins('parties', { code: 'SP-OK', name: 'مورد سداد', type: 'مورد', kind: 'supplier', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000891' });
  H.ins('parties', { code: 'CL-OK', name: 'عميل سداد', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000892' });
  H.ins('trucks', { code: 'TR-OK', plate: 'OK-9', supplier: 'SP-OK', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-OK', client: 'CL-OK', status: 'تم الاتفاق', approval: 'معتمد', date: today, price: 9000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط' });
  H.ins('operations', { code: 'OP-OK', offer: 'OF-OK', truck: 'TR-OK', supplier: 'SP-OK', status: 'تم التسليم', approval: 'معتمد', start_date: today, tons: 5, c_rate: 9000, client_price: 9000, supplier_price: 7000, currency: 'EGP', c_currency: 'EGP', s_currency: 'EGP', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });
  // إثبات تسليم موجود ⇒ البوابة مسموحة
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-OK', kind: 'إثبات تسليم (POD)', name: 'pod.jpg', stored: 'pod.jpg', review: 'معتمد', created_at: new Date().toISOString() });
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }

  const u = H.user('qa-pok', 'accountant', { email_verified: 1 });
  const ck = H.sess(u);
  const r = await H.call('POST', '/api/ledger', { cookie: ck, body: { type: 'سداد لمورد', party: 'SP-OK', operation: 'OP-OK', net: 1000, currency: 'EGP', method: PAYM, date: today } });
  H.ok(r.status === 200, '١) سداد مورد على نقلة عليها إثبات تسليم = ٢٠٠', r.status + ' ' + String((r.json && r.json.error) || r.body || '').slice(0, 220));

  const row = H.db.prepare("SELECT net, party FROM ledger WHERE type='سداد لمورد' AND operation='OP-OK' ORDER BY id DESC LIMIT 1").get() || {};
  H.ok(Number(row.net) === 1000, '٢) الصف اتكتب في الدفتر بالمبلغ', JSON.stringify(row).slice(0, 160));
  H.ok(!/موقوف|تعذّر/.test(String((r.json && r.json.error) || '')), '٣) مفيش رسالة منع في الرد', String((r.json && r.json.error) || '').slice(0, 160));
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
