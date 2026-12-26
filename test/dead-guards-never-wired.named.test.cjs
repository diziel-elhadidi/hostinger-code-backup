'use strict';
// ============================================================================
// DEAD-GUARDS-NEVER-WIRED — نسخة سلوكية (٢٦ ديسمبر ٢٠٢٦)
//   التيست القديم كان بيقيس نص في server.js (`includes("ownergate').checkTruck(")`) — ده مش دليل سلوك.
//   ده بيمشي على المسار الحقيقي: POST /api/operations و PUT /api/operations/:code بعربية مالكها
//   ناقص بيانات، ويتأكد إن الحارس بيمنع فعلًا لما البوابة على block، ومابيمنعش وهي مطفية.
//   node test/dead-guards-never-wired.named.test.cjs
// ============================================================================
const H = require('./_evharness').boot('dead-guards-behaviour');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

(async () => {
  const now = H.D.now();
  // مالك بلا بطاقة رقم قومي + عربية مسجلة عليه
  H.ins('parties', { code: 'SUP-DG', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', created_at: now });
  H.ins('parties', { code: 'OW-NID', name: 'مالك بلا بطاقة', type: 'مالك', phone: '01000000001', status: 'نشط', created_at: now });
  H.ins('trucks', { code: 'TRK-OWN', head_plate: 'OW-1', type: 'تريلا', status: 'متاحة', owner1: 'OW-NID', supplier: 'SUP-DG', license_owner_name: 'مالك بلا بطاقة', insurance_exp: '2027-12-31', head_exp: '2027-12-31', created_at: now });
  // مستندات كاملة للعربية — عشان بوابة التوثيق (٧٠٪) ماتحجبش القياس، ويبقى اللي بيقيس حارس المالك لوحده
  H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-OWN', kind: 'إثبات ملكية', name: 'ملكية.pdf', mime: 'application/pdf', size: 1000, stored: 'k1.pdf', created_at: now });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-OWN', kind: 'صورة العربية — أمامي', name: 'front.jpg', mime: 'image/jpeg', size: 1000, stored: 'k1.jpg', created_at: now });
  // اعتماد المستندات — بوابة التوثيق بتعدّي بس المرفق المعتمد
  for (const _k of ['إثبات ملكية', 'صورة العربية — أمامي']) {
    const _a = H.D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND ref_code=? AND kind=?").get('TRK-OWN', _k);
    if (_a) H.ins('docscore_approvals', { entity: 'trucks', ref_code: 'TRK-OWN', attachment_id: _a.id, kind: _k, by: 'admin', state: 'معتمد', at: now });
  }
  H.ins('trucks', { code: 'TRK-OWN2', head_plate: 'OW-2', type: 'تريلا', status: 'متاحة', owner1: 'OW-NID', supplier: 'SUP-DG', license_owner_name: 'مالك بلا بطاقة', insurance_exp: '2027-12-31', head_exp: '2027-12-31', created_at: now });
  for (const _k of ['إثبات ملكية', 'صورة العربية — أمامي']) {
    H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-OWN2', kind: _k, name: 't2.jpg', mime: 'image/jpeg', size: 1000, stored: 'k-t2.jpg', review: 'معتمد', created_at: now });
    const _a = H.D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND ref_code='TRK-OWN2' AND kind=?").get(_k);
    if (_a) H.ins('docscore_approvals', { entity: 'trucks', ref_code: 'TRK-OWN2', attachment_id: _a.id, kind: _k, by: 'admin', state: 'معتمد', at: now });
  }
  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', city: 'القاهرة', created_at: now });
  H.ins('places', { code: 'PL-ALX', name: 'الإسكندرية', city: 'الإسكندرية', created_at: now });
  H.ins('drivers', { code: 'DRV-1', name: 'سواق تجريبي', phone: '01000000009', status: 'نشط', national_id: '29001011234567', license_exp: '2027-12-31', face_ref_doc: 'DOC-FACE-1', face_ref_approved: 'admin', created_at: now });
  for (const _k of ['رخصة قيادة', 'صورة الوش', 'بطاقة / سجل تجاري', 'تأمين']) {
    H.ins('attachments', { entity: 'drivers', ref_code: 'DRV-1', kind: _k, name: 'd-' + _k + '.jpg', mime: 'image/jpeg', size: 1000, stored: 'k-' + _k + '.jpg', review: 'معتمد', created_at: now });
    const _a = H.D.db.prepare("SELECT id FROM attachments WHERE entity='drivers' AND ref_code='DRV-1' AND kind=?").get(_k);
    if (_a) H.ins('docscore_approvals', { entity: 'drivers', ref_code: 'DRV-1', attachment_id: _a.id, kind: _k, by: 'admin', state: 'معتمد', at: now });
  }
  H.ins('documents', { code: 'DOC-FACE-1', kind: 'صورة الوش', name: 'face.jpg', stored: 'k-face.jpg', uploaded_at: now, created_at: now });
  const ck = H.sess(H.user('dg_admin', 'admin'));
  // بوابة التوثيق (٧٠٪) بوابة تانية — بنطفيها عشان نقيس حارس المالك لوحده
  try { H.D.setSetting('docs_gate_enforce', false); } catch (e) {}

  // (١) البوابة مطفية (الافتراضي): النقلة بتتعمل ومفيش منع ببيانات المالك
  H.D.setSetting('ownergate_gate_mode', 'off');
  const a = await H.call('POST', '/api/operations', { cookie: ck, body: { truck: 'TRK-OWN', status: 'جاري التنفيذ', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', customer: 'CUS-1', driver: 'DRV-1', load_date: '2026-12-27' } });
  ok(!/بيانات مالك العربية ناقصة/.test(String(a.body)), 'البوابة مطفية: مفيش منع ببيانات المالك', a.status + ' ' + String(a.body).slice(0, 120));
  let code = null; try { code = JSON.parse(a.body).code || (JSON.parse(a.body).row && JSON.parse(a.body).row.code) || null; } catch (e) { code = null; }

  // (٢) البوابة block: نفس الطلب بيترفض بسبب بيانات المالك — ده اللي يثبت إن الحارس متوصل فعلًا
  H.D.setSetting('ownergate_gate_mode', 'block');
  const _opsBefore = H.D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  const b = await H.call('POST', '/api/operations', { cookie: ck, body: { truck: 'TRK-OWN', status: 'جاري التنفيذ', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', customer: 'CUS-1', driver: 'DRV-1', load_date: '2026-12-27' } });
  const _opsAfter = H.D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  ok(_opsAfter === _opsBefore, 'ومفيش نقلة اتسجلت في القاعدة (عدد النقلات ' + _opsBefore + ' ⇒ ' + _opsAfter + ')', _opsAfter);
  ok(b.status === 400 && /بيانات مالك العربية ناقصة/.test(String(b.body)), 'إنشاء نقلة بعربية مالكها ناقص ⇒ ٤٠٠ بسبب الحارس', b.status + ' ' + String(b.body).slice(0, 160));
  ok(/بطاقة|قومي|تليفون|رخصة/.test(String(b.body)), 'الرسالة بتسمّي الناقص (بطاقة/تليفون/رخصة)', String(b.body).slice(0, 160));

  // (٣) نفس الحارس على مسار التعديل
  if (code) {
    H.D.db.prepare("UPDATE operations SET status='جاري التنفيذ' WHERE code=?").run(code);
    const c = await H.call('PUT', '/api/operations/' + code, { cookie: ck, body: { truck: 'TRK-OWN2', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', customer: 'CUS-1', driver: 'DRV-1', load_date: '2026-12-27' } });
    ok(c.status === 400 && /بيانات مالك العربية ناقصة/.test(String(c.body)), 'تعديل نقلة لعربية مالكها ناقص ⇒ ٤٠٠ بسبب الحارس', c.status + ' ' + String(c.body).slice(0, 160));
  } else {
    ok(false, 'معرفتش أقرا كود النقلة من رد الإنشاء — مسار التعديل ماتقاسش', String(a.body).slice(0, 160));
  }

  // (٤) عربية بيانات مالكها كاملة: مابتتقفلش حتى والبوابة على block
  H.ins('parties', { code: 'OW-OK', name: 'مالك كامل', type: 'مالك', phone: '01000000002', national_id: '29001010101234', status: 'نشط', created_at: now });
  H.ins('trucks', { code: 'TRK-OK', head_plate: 'OK-1', type: 'تريلا', status: 'متاحة', owner1: 'OW-OK', supplier: 'SUP-DG', license_owner_name: 'مالك كامل', insurance_exp: '2027-12-31', head_exp: '2027-12-31', created_at: now });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-OK', kind: 'إثبات ملكية', name: 'ملكية.pdf', mime: 'application/pdf', size: 1000, stored: 'k1.pdf', created_at: now });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TRK-OK', kind: 'صورة العربية — أمامي', name: 'front.jpg', mime: 'image/jpeg', size: 1000, stored: 'k1.jpg', created_at: now });
  // اعتماد المستندات — بوابة التوثيق بتعدّي بس المرفق المعتمد
  for (const _k of ['إثبات ملكية', 'صورة العربية — أمامي']) {
    const _a = H.D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND ref_code=? AND kind=?").get('TRK-OK', _k);
    if (_a) H.ins('docscore_approvals', { entity: 'trucks', ref_code: 'TRK-OK', attachment_id: _a.id, kind: _k, by: 'admin', state: 'معتمد', at: now });
  }
  const d = await H.call('POST', '/api/operations', { cookie: ck, body: { truck: 'TRK-OK', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', customer: 'CUS-1', driver: 'DRV-1', load_date: '2026-12-27' } });
  ok(!/بيانات مالك العربية ناقصة/.test(String(d.body)), 'عربية مالكها كامل: مفيش منع حتى والبوابة block', d.status + ' ' + String(d.body).slice(0, 120));

  console.log('\n' + pass + ' ok · ' + fail + ' bad');
  process.exit(fail ? 1 : 0);
})().catch((e) => { ok(false, 'الفحص وقع', String((e && e.stack) || e)); console.log('\n' + pass + ' ok · ' + fail + ' bad'); process.exit(1); });
