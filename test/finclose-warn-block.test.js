'use strict';
// ============================================================================
// FINCLOSE-WARN-BLOCK — الإقفال المالي من غير فاتورة (429-ب)
//   التيست بيثبت الحالتين: block بيرمي ٤٠٠ بكود FIN_CLOSE_NO_INVOICE،
//   و warn بيعدّي (٢٠٠) ويسجل صف في dz_finclose_warn.
//   ترتيب مهم: المفتاح بيتسجل block الأول — عشان يثبت إن المفتاح هو اللي بيحكم
//   (مش وضع افتراضي سايب من خطوة سابقة).
//   قبل الباتش (c10b8612): البوابة مش موجودة أصلاً ⇒ الإقفال من غير فاتورة ٢٠٠
//   ⇒ التيست بيفشل عند فحص الـblock.
//   node test/finclose-warn-block.test.js
// ============================================================================
const H = require('./_evharness').boot('finclose');
const W = require('../warngate');
const rows = (n) => {
  const t = W.tbl(n);
  try {
    const ex = H.db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name=?").get(t).c;
    if (!ex) return 0;
    return H.db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c;
  } catch (e) { console.log('  [rows err] ' + String((e && e.message) || e).slice(0, 140)); return -1; }
};

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  H.ins('parties', { code: 'CL-FC', name: 'عميل إقفال', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'كاش', credit_days: 0, phone: '01000000441' });
  H.ins('trucks', { code: 'TR-FC', plate: 'FC-1', status: 'نشط', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-FC', client: 'CL-FC', truck: 'TR-FC', status: 'مؤكدة', approval: 'معتمد', start_date: today, date: today, tons: 5 });
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-FC', kind: 'إثبات تسليم (POD)', name: 'pod.jpg', stored: 'pod.jpg', review: 'معتمد', created_at: new Date().toISOString() });   // إثبات تسليم — حارس podpolicy مش موضوع الاختبار
  // بوابات تانية مش موضوع الاختبار — نقفلها صراحة
  for (const k of ['docs_gate_enforce', 'owner_gate_enforce']) { try { H.D.setSetting(k, false); } catch (e) { } }
  try { H.D.setSetting('closeguard_gate_mode', 'off'); H.D.setSetting('closedocs_gate_mode', 'off'); H.D.bump(); } catch (e) { }

  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }   // بوابة المستندات مش موضوع الاختبار
  const u = H.user('qa-fc', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  const setStatus = (st, extra) => H.call('PUT', '/api/operations/OP-FC', { cookie: ck, body: Object.assign({ status: st }, extra || {}) });
  const opStatus = () => (H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-FC') || {}).status;

  // ٠) الأول: block — لازم يمنع
  H.D.setSetting('finclose_gate_mode', 'block');
  try { H.D.bump(); } catch (e) { }
  H.ok(W.mode('finclose') === 'block', '٠) المفتاح اتسجل block الأول', W.mode('finclose'));
  const OVR = { fin_close_override: 'اختبار بوابة الإقفال المالي — بدون فاتورة' };   // مسار التجاوز الموثق، عشان البوابات التانية (تسوية المورد) ماتحجبش فحص finclose
  const r1 = await setStatus('مقفلة مالياً', OVR);
  H.ok(r1.status === 400, '١) إقفال مالي بلا فاتورة في وضع block = ٤٠٠', r1.status + ' ' + String((r1.json && r1.json.error) || r1.body || '').slice(0, 200));
  H.ok(String((r1.json && (r1.json.code || r1.json.error)) || '').indexOf('FIN_CLOSE_NO_INVOICE') >= 0, '١ب) الكود FIN_CLOSE_NO_INVOICE في الرد', JSON.stringify(r1.json || {}).slice(0, 200));
  H.ok(String(opStatus()) !== 'مقفلة مالياً', '١ج) النقلة مااتقفلتش', opStatus());

  // ١) بعدين: warn — يعدّي ويسجل
  H.D.setSetting('finclose_gate_mode', 'warn');
  try { H.D.bump(); } catch (e) { }
  const before = rows('finclose');
  const r2 = await setStatus('مقفلة مالياً', OVR);
  H.ok(r2.status === 200, '٢) نفس الإقفال في وضع warn = ٢٠٠', r2.status + ' ' + String((r2.json && r2.json.error) || r2.body || '').slice(0, 200));
  H.ok(String(opStatus()) === 'مقفلة مالياً', '٢ب) النقلة اتقفلت فعلاً في وضع warn', opStatus());
  const after = rows('finclose');
  H.ok(after === before + 1, '٢ج) صف واحد في dz_finclose_warn', 'before=' + before + ' after=' + after);

  // ٢) لما فيه فاتورة: block بعدّي عادي — نقلة تانية بفاتورة من الأول
  H.ins('operations', { code: 'OP-FC2', client: 'CL-FC', truck: 'TR-FC', status: 'مؤكدة', approval: 'معتمد', start_date: today, tons: 5 });
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-FC2', kind: 'إثبات تسليم (POD)', name: 'pod2.jpg', stored: 'pod2.jpg', review: 'معتمد', created_at: new Date().toISOString() });
  H.ins('invoices', { invoice_no: 'INV-FC2', op_code: 'OP-FC2', party_code: 'CL-FC', party_name: 'عميل إقفال', issue_date: today, due_date: today, currency: 'EGP', subtotal: 1000, vat_rate: 0, vat_amount: 0, total: 1000, status: 'صادرة', is_test: 0, created_at: new Date().toISOString(), created_by: 'qa' });
  H.D.setSetting('finclose_gate_mode', 'block');
  try { H.D.bump(); } catch (e) { }
  const r4 = await H.call('PUT', '/api/operations/OP-FC2', { cookie: ck, body: Object.assign({ status: 'مقفلة مالياً' }, OVR) });
  const st2 = (H.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-FC2') || {}).status;
  H.ok(r4.status === 200 && String(st2) === 'مقفلة مالياً', '٣) إقفال نقلة عليها فاتورة في وضع block = ٢٠٠ (البوابة مش بتعطّل الشغل العادي)', r4.status + '/' + st2 + ' ' + String((r4.json && r4.json.error) || '').slice(0, 160));
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
