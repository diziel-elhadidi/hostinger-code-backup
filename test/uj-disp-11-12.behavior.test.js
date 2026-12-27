'use strict';
// ============================================================================
// test/uj-disp-11-12.behavior.test.js — UJ-DISP-11-12
//   نزاع مالي مفتوح على النقلة بيمنع القفل المالي (stages.openFinancialDispute + حارس
//   في مسار حفظ النقلة، server.js). الإصلاح `a314718e`.
//   الفحص عبر الراوت: PUT /api/operations/<code> لحالة «مقفلة مالياً».
// ============================================================================
const H = require('./_evharness').boot('disp11');
const D = H.D;
const ADM = H.user('disp_admin', 'admin');
const cookie = H.sess(ADM);
const FX = require('./fixtures/full-money-trip').setup(H);

// بوابة توثيق العربية (٧٠٪) حارس تاني مش بتاع البند — منزّلها لصفر عشان الفحص يقيس النزاع بس
D.setSetting('docscore', Object.assign({}, (D.getSettings() || {}).docscore || {}, { gates: { trucks: { min: 0 }, drivers: { min: 0 } } }));
const t = FX.buildFullMoneyTrip({ tag: 'A', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
// نقلة تانية مفتوحة (مش مقفولة مالياً) عشان نحاول نقفلها
const base = D.db.prepare('SELECT * FROM operations WHERE code=?').get(t.operation);
const mk = (code, extra) => { const o = Object.assign({}, base, extra || {}); delete o.id; o.code = code; o.status = 'تم التفريغ'; o.tons = 10; o.qty_plan = 10; o.unit = o.unit || 'طن'; o.created_at = D.now();
  const cols = Object.keys(o).filter((k) => H.cols('operations').has(k));
  D.db.prepare('INSERT INTO operations (' + cols.map((c) => '"' + c + '"').join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')').run(...cols.map((c) => o[c])); };
mk('OP-D1'); mk('OP-D2');
H.ins('attachments', { entity: 'operations', ref_code: 'OP-D1', kind: 'إثبات تسليم (POD)', name: 'pod1.jpg', stored: 'x', size: 1, created_at: D.now() });
H.ins('attachments', { entity: 'operations', ref_code: 'OP-D2', kind: 'إثبات تسليم (POD)', name: 'pod2.jpg', stored: 'x', size: 1, created_at: D.now() });
H.ins('invoices', { invoice_no: 'INV-D1', op_code: 'OP-D1', party_code: 'CL-A', party_name: 'عميل A', issue_date: '2026-12-21', total: 10300, subtotal: 10300, vat_amount: 0, status: 'صادرة', created_at: D.now(), created_by: 't' });
H.ins('invoices', { invoice_no: 'INV-D2', op_code: 'OP-D2', party_code: 'CL-A', party_name: 'عميل A', issue_date: '2026-12-21', total: 10300, subtotal: 10300, vat_amount: 0, status: 'صادرة', created_at: D.now(), created_by: 't' });
D.bump();
const stOf = (c) => (D.db.prepare('SELECT status FROM operations WHERE code=?').get(c) || {}).status;

(async () => {
  // نزاع مالي مفتوح على OP-D1
  H.ins('incidents', { code: 'INC-D1', operation: 'OP-D1', type: 'نزاع مالي', status: 'مفتوح', title: 'نزاع على فرق سعر', created_at: D.now() });
  D.bump();

  const r1 = await H.call('PUT', '/api/operations/OP-D1', { cookie, body: { status: 'مقفلة مالياً', fin_close_override: 'اختبار بوابة النزاع المالي', fin_close_reason: 'اختبار بوابة النزاع' } });
  H.ok(r1 && r1.status === 400, '١) ★ القفل المالي مرفوض مع نزاع مفتوح (٤٠٠)', [r1 && r1.status, (r1 && r1.json && r1.json.error) || '']);
  H.ok(stOf('OP-D1') !== 'مقفلة مالياً', '٢) النقلة مااتقفلتش', stOf('OP-D1'));

  // نفس النقلة من غير نزاع ⇒ تتقفل
  const r2 = await H.call('PUT', '/api/operations/OP-D2', { cookie, body: { status: 'مقفلة مالياً', fin_close_override: 'اختبار بوابة النزاع المالي', fin_close_reason: 'اختبار بوابة النزاع' } });
  H.ok(r2 && r2.status === 200, '٣) من غير نزاع القفل مسموح (٢٠٠)', [r2 && r2.status, (r2 && r2.json && r2.json.error) || '']);
  H.ok(stOf('OP-D2') === 'مقفلة مالياً', '٤) النقلة التانية اتقفلت', stOf('OP-D2'));

  // بعد حل النزاع ⇒ تتقفل
  D.db.prepare("UPDATE incidents SET status='تم الحل' WHERE code='INC-D1'").run(); D.bump();
  const r3 = await H.call('PUT', '/api/operations/OP-D1', { cookie, body: { status: 'مقفلة مالياً', fin_close_override: 'اختبار بوابة النزاع المالي', fin_close_reason: 'اختبار بوابة النزاع' } });
  H.ok(r3 && r3.status === 200, '٥) بعد حل النزاع القفل مسموح', [r3 && r3.status, (r3 && r3.json && r3.json.error) || '']);
  H.ok(stOf('OP-D1') === 'مقفلة مالياً', '٦) النقلة اتقفلت بعد الحل', stOf('OP-D1'));

  FX.cleanupAll();
  H.done('UJ-DISP-11-12');
})();
