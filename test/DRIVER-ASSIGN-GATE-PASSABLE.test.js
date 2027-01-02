'use strict';
// ============================================================================
// DRIVER-ASSIGN-GATE-PASSABLE — «بوابة السواق ٦٠٪: مسار الاعتماد شغال ولا لأ؟»
// ----------------------------------------------------------------------------
// البند: PROD-NO-DRIVER-PASSES-ASSIGN-GATE (٣٨٧١) — «١٤ سواق على برود، ٠ بيعدّي
// شرط الإسناد» ⇒ مفيش نقلة تتسند لسواق.
//
// حساب البوابة من docscore.js:31-36 (حد السواقين ٦٠٪):
//   الرقم القومي ٢٥ + رخصة القيادة ٢٥ = ٥٠٪ ⇒ أقل من الحد.
//   اللي بيكمّلها: صورة الوجه المعتمدة ٢٠ (⇒ ٧٠٪) أو تاريخ انتهاء الرخصة ١٥ (⇒ ٦٥٪).
//   الحدّين (٦٠/٧٠) مش بنغيّرهم — التيست بيقيس، مش بيعدّل.
//
// التيست بيجاوب ٤ أسئلة على الكود الحقيقي:
//   ١) سواق بالرقم القومي والرخصة بس = ٥٠٪، وإسناده لنقلة ٤٠٠ (البوابة شغالة).
//   ٢) مين يقدر يسجّل صورة الوجه ومين يعتمدها — بالأدوار.
//   ٣) هل الاعتماد بيكتب face_ref_approved فعلًا على صف السواق (سؤال الـmain).
//   ٤) بعد الاعتماد النسبة ٧٠٪ والإسناد يعدّي (البوابة بتتفتح بمسار المنتج).
// node test/DRIVER-ASSIGN-GATE-PASSABLE.test.js
// ============================================================================
const H = require('./_evharness').boot('driver-assign-gate');
const D = H.D;

let pass = 0, fail = 0;
const fmt = (v) => { try { return (v && typeof v === 'object') ? JSON.stringify(v) : String(v); } catch (e) { return '[?]'; } };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + fmt(x).slice(0, 300) : '')); } };
const today = new Date().toISOString().slice(0, 10);

(async () => {
  H.ins('employees', { code: 'EMP-DR', name: 'موظف تشغيل', status: 'نشط' });
  const ops = H.sess(H.user('ops_dr', 'operations', { employee: 'EMP-DR' }));
  const data = H.sess(H.user('data_dr', 'data'));
  const adm = H.sess(H.user('admin_dr', 'admin'));

  H.ins('parties', { code: 'P-DR', name: 'عميل السواق', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, is_test: 0 });
  // عربية مكتملة التوثيق (٨٠٪) عشان ما تبقاش هي اللي بتمنع الإسناد
  H.ins('trucks', { code: 'TR-DR', head_plate: 'TR-DR', ops_emp: 'EMP-DR', type: 'جامبو', status: 'متاحة', approval: 'معتمد', insurance_exp: '2028-12-31', head_exp: '2028-12-31', gross_kg: 40000, empty_kg: 12000, axle_config: '٣ محاور', is_test: 0 });
  for (const k of ['توكيل', 'صورة العربية — أمامي']) H.ins('attachments', { entity: 'trucks', ref_code: 'TR-DR', kind: k, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa_dr', review: 'معتمد', status: 'معتمد' });
  // السواق: رقم قومي (١٤ رقم) + رخصة — زي ما البند بيوصف «سليمين عند الكل»
  H.ins('drivers', { code: 'DRV-X', name: 'سواق البوابة', national_id: '29001011234567', license_no: 'LIC-1', license_class: 'ثالثة', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('operations', { code: 'OP-DR', client: 'P-DR', truck: 'TR-DR', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'موافق', start_date: today, client_price: 10000, is_test: 0 });
  try { D.bump(); } catch (e) {}

  // ---------- ١) النسبة والناقص ----------
  let r = await H.call('GET', '/api/docscore/drivers/DRV-X', { cookie: ops });
  let j = r.json || {};
  ok(r.status === 200 && j.score === 50, '١) سواق بالرقم القومي والرخصة = ٥٠٪ (٢٥ + ٢٥) — أقل من حد ٦٠', { status: r.status, score: j.score });
  const miss = (j.missing || []).map(String).join(' | ');
  ok(/وش|وجه/.test(miss) && /انتهاء الرخصة/.test(miss), '١-ب) الناقص: صورة الوجه المعتمدة + تاريخ انتهاء الرخصة', miss);

  // ---------- ٢) البوابة بتمنع الإسناد (الضابط السالب المدمج) ----------
  r = await H.call('PUT', '/api/operations/OP-DR', { cookie: ops, body: { driver: 'DRV-X', change_reason: 'إسناد سواق للنقلة' } });
  ok(r.status === 400 && /٦٠٪|60٪/.test(String((r.json && r.json.error) || '')), '٢) إسناد سواق ٥٠٪ ⇒ ٤٠٠ «أقل من الحد ٦٠٪» (البوابة شغالة)', { status: r.status, error: r.json && r.json.error });

  // ---------- ٣) مين يسجّل الصورة ومين يعتمدها ----------
  H.ins('documents', { code: 'DOC-FACE-1', name: 'صورة وجه', stored: 'x.jpg', mime: 'image/jpeg', size: 10, title: 'صورة وجه', uploaded_at: D.now(), created_at: D.now(), created_by: 'qa_dr' });
  r = await H.call('POST', '/api/face-approvals/DRV-X/doc', { cookie: ops, body: { doc: 'DOC-FACE-1' } });
  const opsDocStatus = r.status;
  ok(opsDocStatus === 403, '٣) حساب عمليات مابيسجّلش صورة الوجه (الأدوار: أدمن/تنفيذي/بيانات) — ٤٠٣', { status: r.status, error: r.json && r.json.error });
  r = await H.call('POST', '/api/face-approvals/DRV-X/doc', { cookie: data, body: { doc: 'DOC-FACE-1' } });
  ok(r.status === 200, '٣-ب) حساب بيانات بيسجّلها ⇒ ٢٠٠', { status: r.status, error: r.json && r.json.error });
  r = await H.call('POST', '/api/face-approvals/DRV-X/approve', { cookie: ops, body: {} });
  ok(r.status === 403, '٣-ج) حساب عمليات مابيعتمدش الصورة — الاعتماد لمدير النظام فقط', { status: r.status, error: r.json && r.json.error });

  // ---------- ٤) الاعتماد بيكتب face_ref_approved فعلًا؟ ----------
  const before = D.db.prepare('SELECT face_ref_doc, face_ref_approved FROM drivers WHERE code=?').get('DRV-X');
  ok(String(before.face_ref_doc || '') === 'DOC-FACE-1' && !String(before.face_ref_approved || '').trim(), '٤) تسجيل الصورة بيكتب face_ref_doc وبيسيب الاعتماد فاضي (حالة «مستني»)');
  r = await H.call('POST', '/api/face-approvals/DRV-X/approve', { cookie: adm, body: {} });
  const after = D.db.prepare('SELECT face_ref_doc, face_ref_approved FROM drivers WHERE code=?').get('DRV-X');
  ok(r.status === 200, '٤-ب) الأدمن يعتمد ⇒ ٢٠٠', { status: r.status, error: r.json && r.json.error });
  ok(String(after.face_ref_approved || '').trim().length > 0, '٤-ج) **الاعتماد بيكتب face_ref_approved على صف السواق** (مسار الاعتماد شغال، مش مكسور)', after);

  // ---------- ٥) النسبة والإسناد ----------
  r = await H.call('GET', '/api/docscore/drivers/DRV-X', { cookie: ops });
  ok(r.json && r.json.score === 70, '٥) بعد الاعتماد ⇒ ٧٠٪ (فوق حد ٦٠)', r.json && r.json.score);
  // بوابة النسبة (٦٠٪) اتفتحت — اللي لسه بيقفل هو بوابة الإسناد (assigngate) بشروطها التانية.
  r = await H.call('PUT', '/api/operations/OP-DR', { cookie: ops, body: { driver: 'DRV-X', change_reason: 'إسناد سواق للنقلة' } });
  ok(r.status === 400 && !/أقل من الحد/.test(String((r.json && r.json.error) || '')), '٥-ب) بوابة النسبة مابقتش هي المانع (مفيش «أقل من الحد»)', { status: r.status, error: String((r.json && r.json.error) || '').slice(0, 160) });

  // ---------- ٦) البديل التاني: تاريخ انتهاء الرخصة لوحده يكفي (٦٥٪) ----------
  H.ins('drivers', { code: 'DRV-Y', name: 'سواق بالتأريخ', national_id: '29001011234568', license_no: 'LIC-2', license_exp: '2029-06-30', status: 'نشط', approval: 'معتمد', is_test: 0 });
  try { D.bump(); } catch (e) {}
  r = await H.call('GET', '/api/docscore/drivers/DRV-Y', { cookie: ops });
  ok(r.json && r.json.score === 65, '٦) رقم قومي + رخصة + تاريخ انتهاء ساري = ٦٥٪ ⇒ بيعدّي من غير صورة وجه', r.json && r.json.score);

  // ---------- ٧) البوابة التانية (assigngate) بتقفل على ٣ حاجات كمان: تاريخ الرخصة + سجل تجاري + تأمين ----------
  r = await H.call('PUT', '/api/operations/OP-DR', { cookie: ops, body: { driver: 'DRV-X', change_reason: 'إسناد سواق للنقلة' } });
  const err2 = String((r.json && r.json.error) || '');
  ok(r.status === 400 && /رخصة القيادة/.test(err2) && /السجل التجاري/.test(err2) && /التأمين/.test(err2),
    '٧) بعد ٧٠٪ لسه مرفوض — بوابة الإسناد (assigngate) عايزة تاريخ رخصة + سجل تجاري + تأمين معتمدين (بند ٣٨٤)', { status: r.status, error: err2.slice(0, 200) });

  // ---------- ٨) المكتب يكمّل الثلاثة من مساراته الحقيقية ----------
  // حقل الرخصة: عدّاد الأعمدة الافتراضي لملف السواق (editDefault) = أدمن/تنفيذي/بيانات — مش عمليات.
  r = await H.call('PUT', '/api/drivers/DRV-X', { cookie: ops, body: { license_exp: '2029-01-01' } });
  ok(r.status === 403, '٨) **حساب عمليات مابيعدّلش تاريخ الرخصة** (٤٠٣) — اللي بيعدّله أدمن/تنفيذي/بيانات', { status: r.status, error: r.json && r.json.error });
  r = await H.call('PUT', '/api/drivers/DRV-X', { cookie: data, body: { license_exp: '2029-01-01' } });
  ok(r.status === 200, '٨-أ) حساب بيانات بيسجّل تاريخ الرخصة ⇒ ٢٠٠', { status: r.status, error: r.json && r.json.error });
  for (const k of ['بطاقة / سجل تجاري', 'تأمين']) {
    let u2 = await H.call('POST', '/api/attachments', { cookie: ops, body: { entity: 'drivers', code: 'DRV-X', kind: k, name: 'd.pdf', data: 'JVBERi0xLjQKJSB0ZXN0Cg==', reason: 'ورق السواق وصل للمكتب', source: 'camera' } });
    ok(u2.status === 200 && u2.json && u2.json.id, '٨-ب) رفع «' + k + '» على السواق ⇒ ٢٠٠', { status: u2.status, body: String(u2.body).slice(0, 140) });
    if (u2.json && u2.json.id) {
      const ap = await H.call('POST', '/api/docscore/approve', { cookie: ops, body: { entity: 'drivers', code: 'DRV-X', kind: k, attachment_id: u2.json.id } });
      ok(ap.status === 200, '٨-ج) اعتماد «' + k + '» ⇒ ٢٠٠', { status: ap.status, body: String(ap.body).slice(0, 140) });
    }
  }
  try { D.bump(); } catch (e) {}

  // ---------- ٩) الإسناد يعدّي ----------
  r = await H.call('PUT', '/api/operations/OP-DR', { cookie: ops, body: { driver: 'DRV-X', change_reason: 'إسناد سواق للنقلة' } });
  ok(r.status === 200, '٩) الإسناد عدّى بعد استكمال الخمسة ⇒ ٢٠٠ (البوابة بتتفتح بمسارات المكتب)', { status: r.status, error: r.json && r.json.error });

  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e).toString().slice(0, 500)); process.exit(1); });
