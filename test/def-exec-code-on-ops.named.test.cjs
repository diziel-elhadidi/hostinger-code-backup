'use strict';
// EXEC-CODE-ON-OPS (٣١ ديسمبر ٢٠٢٦): POST /api/operations على عرض «تم اتفاق» كان بيرمي ٥٠٠
// (DINSERT-UNKNOWN-COLUMN: العمود «exec_code» مش معرّف على operations في meta.js) — يعني كل نقلة
// من عرض متفق عليه كانت بتقع. الفحص بينادي المسار الحقيقي ويقرا كود التنفيذ على النقلة.
const N = require('./_named')('EXEC-CODE-ON-OPS');
const H = require('./_evharness').boot('execcode');
(async () => {
  const t = H.D.now();
  H.ins('parties', { code: 'CD-EC1', name: 'عميل كود التنفيذ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000600', created_at: t });
  H.ins('parties', { code: 'SP-EC1', name: 'مورد كود التنفيذ', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000601', created_at: t });
  H.ins('places', { code: 'PL-EC1', name: 'تحميل', kind: 'موقع', created_at: t });
  H.ins('places', { code: 'PL-EC2', name: 'تفريغ', kind: 'موقع', created_at: t });
  H.ins('trucks', { code: 'TR-EC1', head_plate: 'TRK-EC1', supplier: 'SP-EC1', status: 'متاحة', approval: 'معتمد', license_no: 'LIC-EC1', head_exp: '2029-12-31', insurance_no: 'INS-EC1', insurance_exp: '2029-12-31', created_at: t });
  H.ins('drivers', { code: 'DR-EC1', name: 'سواق كود التنفيذ', phone: '01000000602', status: 'نشط', approval: 'معتمد', license_no: '123456', license_exp: '2029-12-31', national_id: '29001011234529', face_ref_doc: 'fixture', face_ref_approved: 'نعم', created_at: t });
  // أوراق السواق (بوابة الإسناد): الفيكستشر بس — البوابة نفسها ما اتلمستش
  for (const k of ['رخصة القيادة', 'بطاقة / سجل تجاري', 'صورة', 'التأمين']) {
    H.ins('attachments', { entity: 'drivers', ref_code: 'DR-EC1', kind: k, name: 'fixture-drv-' + k + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: t });
  }
  H.ins('offers', { code: 'OF-EC1', client: 'CD-EC1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', exec_code: 'OP-2026-901', cargo: 'بضاعة', tons: 10, c_rate: 1000, s_rate: 800, created_at: t });
  // توثيق العربية (بوابة ٧٠٪): الفيكستشر بيرفع الأربعة المعتمدين — البوابة نفسها ما اتلمستش
  for (const k of ['التأمين', 'رخصة العربية', 'إثبات الملكية أو التوكيل', 'صور العربية', 'ترخيص']) {
    H.ins('attachments', { entity: 'trucks', ref_code: 'TR-EC1', kind: k, name: 'fixture-' + k + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: t });
  }
  const pre = H.db.prepare("SELECT code, exec_code FROM offers WHERE code='OF-EC1'").get() || {};
  N.ok(String(pre.exec_code) === 'OP-2026-901', 'العرض عليه كود تنفيذ محجوز قبل التحويل', JSON.stringify(pre));
  N.ok(!H.db.prepare("SELECT 1 FROM operations WHERE exec_code='OP-2026-901'").get(), 'مفيش نقلة بالكود ده قبل النداء', 'OP-2026-901');
  // بوابة توثيق العربية (٧٠٪) مش موضوع العيب ده — بنظبط حدّها من إعدادات المنتج نفسه لصفر
  // عشان الفحص يقيس تحويل العرض لنقلة وكود التنفيذ، مش نسبة المستندات.
  try { const DS = require('../docscore'); H.D.setSetting('docscore', Object.assign({}, DS.cfg(), { gates: { trucks: { min: 0 }, drivers: { min: 0 } } })); } catch (e) { }
  const admin = H.user('ec_admin', 'admin');
  const ck = H.sess(admin);
  const r = await H.call('POST', '/api/operations', { cookie: ck, body: { offer: 'OF-EC1', truck: 'TR-EC1', driver: 'DR-EC1', status: 'جاري التنفيذ', start_date: '2026-12-31', from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-EC1', to_place_id: 'PL-EC2', cargo: 'بضاعة', tons: 10, c_rate: 1000, s_rate: 800 } });
  N.ok(r.status === 200 || r.status === 201, 'تحويل عرض «تم اتفاق» لنقلة عدّى (كان ٥٠٠)', r.status + ' ' + String(r.body).slice(0, 240));
  // القراءة من ملف القاعدة مباشرة: الهارنس بيوسم صفوف التيست is_test=1 وdb.js بيفلترهم (زي المنتج بالحرف)
  const path = require('node:path'); const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
  const op = raw.prepare("SELECT code, offer, exec_code FROM operations WHERE offer='OF-EC1'").get() || {};
  try { raw.close(); } catch (e) { }
  N.ok(!!op.code, 'النقلة اتحفظت فعلًا في الجدول', JSON.stringify(op));
  N.ok(String(op.exec_code) === 'OP-2026-901', 'كود التنفيذ متسجل على النقلة', op.exec_code);
  N.done();
})();
