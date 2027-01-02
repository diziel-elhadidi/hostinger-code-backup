'use strict';
// ============================================================================
// OPS-MGR-DRIVER-FILE — قرار محمد (٢ يناير ٢٠٢٧ عبر main): «بفتح الإدخال وبقفل الاعتماد»
// ----------------------------------------------------------------------------
// البند الأصلي: PROD-NO-DRIVER-PASSES-ASSIGN-GATE (٣٨٧١) — «١٤ سواق، ٠ بيعدّي».
// السبب الحقيقي: مفيش دور غير الأدمن يقدر يخلّص ملف سواق (DRIVER-FILE-ADMIN-ONLY-BOTTLENECK).
// القرار:
//   ١) `ops_mgr` يعدّل «تاريخ انتهاء الرخصة» — إدخال بيانات، مش اعتماد.
//   ٢) `ops_mgr` يسجّل صورة الوجه — ومش يعتمدها (الاعتماد أدمن بس).
//   ٣) رفع «تأمين» من المكتب: المسح الضوئي مقبول بعلامة مصدر «office» — الاعتماد زي ما هو.
//   ٤) اللي مفتحش: الاعتماد · حقول الفلوس · حقول الاعتماد (face_ref_approved).
// node test/OPS-MGR-DRIVER-FILE.test.js
// ============================================================================
const H = require('./_evharness').boot('ops-mgr-driver-file');
const D = H.D;

let pass = 0, fail = 0;
const fmt = (v) => { try { return (v && typeof v === 'object') ? JSON.stringify(v) : String(v); } catch (e) { return '[?]'; } };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + fmt(x).slice(0, 300) : '')); } };
const today = new Date().toISOString().slice(0, 10);

(async () => {
  const opsMgr = H.sess(H.user('opsmgr_df', 'ops_mgr'));
  const adm = H.sess(H.user('admin_df', 'admin'));
  const ops = H.sess(H.user('ops_df', 'operations'));

  H.ins('drivers', { code: 'DRV-DF', name: 'سواق ملف', national_id: '29001011234567', license_no: 'LIC-DF', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('documents', { code: 'DOC-DF-1', name: 'صورة وجه', stored: 'x.jpg', mime: 'image/jpeg', size: 10, uploaded_at: D.now(), created_at: D.now(), created_by: 'qa_df' });
  H.ins('parties', { code: 'P-DF', name: 'عميل ملف', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, is_test: 0 });
  H.ins('operations', { code: 'OP-DF', client: 'P-DF', status: 'جاري التنفيذ', approval: 'معتمد', client_ok: 'موافق', start_date: today, client_price: 10000, is_test: 0 });
  try { D.bump(); } catch (e) {}

  // ---------- ١) تاريخ انتهاء الرخصة: ops_mgr يكتبه ----------
  let r = await H.call('PUT', '/api/drivers/DRV-DF', { cookie: opsMgr, body: { license_exp: '2029-01-01' } });
  const drv = () => D.db.prepare('SELECT license_exp, face_ref_doc, face_ref_approved FROM drivers WHERE code=?').get('DRV-DF');
  ok(r.status === 200 && String(drv().license_exp) === '2029-01-01', '١) ops_mgr يعدّل تاريخ انتهاء الرخصة ⇒ ٢٠٠ والحقل اتكتب', { status: r.status, row: drv() });
  r = await H.call('PUT', '/api/drivers/DRV-DF', { cookie: ops, body: { license_exp: '2030-01-01' } });
  ok(r.status === 403, '١-ب) حساب عمليات العادي لسه مابيعدّلش الرخصة (٤٠٣) — التوسيع لمدير التشغيل بس', { status: r.status, error: r.json && r.json.error });

  // ---------- ٢) تسجيل صورة الوجه: ops_mgr يسجّل ----------
  r = await H.call('POST', '/api/face-approvals/DRV-DF/doc', { cookie: opsMgr, body: { doc: 'DOC-DF-1' } });
  ok(r.status === 200 && String(drv().face_ref_doc) === 'DOC-DF-1', '٢) ops_mgr يسجّل صورة الوجه ⇒ ٢٠٠ والمرجع اتكتب', { status: r.status, error: r.json && r.json.error, row: drv() });

  // ---------- ٣) الاعتماد مقفول ----------
  r = await H.call('POST', '/api/face-approvals/DRV-DF/approve', { cookie: opsMgr, body: {} });
  ok(r.status === 403 && !String(drv().face_ref_approved || '').trim(), '٣) ops_mgr **مش** بيعتمد الصورة ⇒ ٤٠٣ والحقل فضل فاضي', { status: r.status, row: drv() });
  r = await H.call('PUT', '/api/drivers/DRV-DF', { cookie: opsMgr, body: { face_ref_approved: 'أنا وافقت' } });
  ok(!String(drv().face_ref_approved || '').trim(), '٣-ب) ops_mgr مابيكتبش حقل الاعتماد من تعديل الملف كمان (الحقل فضل فاضي)', { status: r.status, row: drv() });
  r = await H.call('POST', '/api/face-approvals/DRV-DF/approve', { cookie: adm, body: {} });
  ok(r.status === 200 && String(drv().face_ref_approved || '').trim().length > 0, '٣-ج) الأدمن يعتمد ⇒ ٢٠٠ والحقل اتكتب', { status: r.status, row: drv() });

  // ---------- ٤) تأمين: رفع المكتب بمسح ضوئي ----------
  const pdf = 'JVBERi0xLjQKJSB0ZXN0Cg==';
  r = await H.call('POST', '/api/attachments', { cookie: opsMgr, body: { entity: 'drivers', code: 'DRV-DF', kind: 'تأمين', name: 'ins.pdf', data: pdf, reason: 'التأمين وصل المكتب ورقي', source: 'office' } });
  const attId = r.json && r.json.id;
  const att = attId ? D.db.prepare('SELECT kind, source FROM attachments WHERE id=?').get(attId) : null;
  ok(r.status === 200 && !!attId && att && String(att.source) === 'office', '٤) ops_mgr يرفع «تأمين» كمسح ضوئي من المكتب ⇒ ٢٠٠ بعلامة مصدر office', { status: r.status, att, error: r.json && r.json.error });

  // ---------- ٥) من غير علامة مصدر لسه مرفوض (الضابط السالب) ----------
  r = await H.call('POST', '/api/attachments', { cookie: opsMgr, body: { entity: 'drivers', code: 'DRV-DF', kind: 'تأمين', name: 'ins2.pdf', data: pdf, reason: 'التأمين وصل المكتب ورقي' } });
  ok(r.status === 400 && /كاميرا|جاية منين/.test(String((r.json && r.json.error) || '')), '٥) بدون مصدر لسه مرفوض — التخفيف بعلامة، مش فتح الباب', { status: r.status, error: r.json && r.json.error });

  // ---------- ٦) حقول الفلوس مااتفتحتش ----------
  r = await H.call('PUT', '/api/operations/OP-DF', { cookie: opsMgr, body: { cancel_fee: 99999 } });
  const fee = D.db.prepare('SELECT cancel_fee f FROM operations WHERE code=?').get('OP-DF').f;
  ok(r.status === 403 || fee == null, '٦) ops_mgr مابيعدّلش «رسوم الإلغاء» على النقلة (حقل فلوس محصور على الإدارة)', { status: r.status, fee, error: r.json && r.json.error });

  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e).toString().slice(0, 500)); process.exit(1); });
