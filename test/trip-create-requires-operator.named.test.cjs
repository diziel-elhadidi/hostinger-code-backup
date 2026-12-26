'use strict';
// ============================================================================
// TRIP-CREATE-REQUIRES-OPERATOR — النقلة ماتتعملش على عربية من غير مورد مربوط.
//   قرار محمد 266511945 (٢٦ ديسمبر ٨:١٤ م). كان الشرط الوحيد على المورد في server.js:913
//   وبيفحص «المورد المعتمد» بس لو موجود، وجوه مسار إعادة الإسناد — فمورد ناقص كان بيعدّي.
//   السلوك المقيس: POST /api/operations بعربية بلا مورد ⇒ ٤٠٠ بالرسالة؛ وبعد ربط المورد ⇒ ٢٠٠.
//   node test/trip-create-requires-operator.named.test.cjs
// ============================================================================
const H = require('./_evharness').boot('trip-requires-operator');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

(async () => {
  const now = H.D.now();
  // طرفين: مالك بمستنداته + مورد معتمد
  H.ins('parties', { code: 'TP-OWN', name: 'مالك كامل', type: 'مالك', phone: '01000000041', national_id: '29001011234567', status: 'نشط', created_at: now });
  H.ins('parties', { code: 'TP-SUP', name: 'مورد معتمد', type: 'مورد', status: 'نشط', approval: 'معتمد', created_at: now });
  H.ins('parties', { code: 'TP-CL', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
  H.ins('places', { code: 'TP-CAI', name: 'القاهرة', city: 'القاهرة', created_at: now });
  H.ins('places', { code: 'TP-ALX', name: 'الإسكندرية', city: 'الإسكندرية', created_at: now });
  H.ins('drivers', { code: 'TP-DRV', name: 'سواق', phone: '01000000042', status: 'نشط', national_id: '29001011234568', license_exp: '2027-12-31', license_no: 'L-9', face_ref_doc: 'TP-FACE', face_ref_approved: 'admin', created_at: now });
  H.ins('documents', { code: 'TP-FACE', kind: 'صورة الوش', name: 'f.jpg', stored: 'f.jpg', uploaded_at: now, created_at: now });
  for (const k of ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين']) {
    H.ins('attachments', { entity: 'drivers', ref_code: 'TP-DRV', kind: k, name: 'd.jpg', mime: 'image/jpeg', size: 900, stored: 'tp.jpg', review: 'معتمد', created_at: now });
  }
  // عربية كاملة التوثيق — من غير مورد
  H.ins('trucks', { code: 'TP-TRK', head_plate: 'ط ب 1', type: 'تريلا', status: 'متاحة', owner1: 'TP-OWN', license_owner_name: 'مالك كامل', insurance_exp: '2027-12-31', head_exp: '2027-12-31', gps_no: 'G9', created_at: now });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TP-TRK', kind: 'إثبات ملكية', name: 'o.pdf', mime: 'application/pdf', size: 900, stored: 'tp2.pdf', review: 'معتمد', created_at: now });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TP-TRK', kind: 'صورة العربية — أمامي', name: 'p.jpg', mime: 'image/jpeg', size: 900, stored: 'tp3.jpg', review: 'معتمد', created_at: now });
  // اعتماد المستندات في docscore كمان — البوابة بتعدّي المرفق المعتمد بس
  for (const [ent, ref, kinds] of [['trucks', 'TP-TRK', ['إثبات ملكية', 'صورة العربية — أمامي']], ['drivers', 'TP-DRV', ['رخصة قيادة', 'بطاقة / سجل تجاري', 'تأمين']]]) {
    for (const k of kinds) {
      const a = H.D.db.prepare("SELECT id FROM attachments WHERE entity=? AND ref_code=? AND kind=?").get(ent, ref, k);
      if (a) H.ins('docscore_approvals', { entity: ent, ref_code: ref, attachment_id: a.id, kind: k, by: 'admin', state: 'معتمد', at: now });
    }
  }
  H.D.setSetting('ownergate_gate_mode', 'off');

  const ck = H.sess(H.user('tp_admin', 'admin'));
  const body = { truck: 'TP-TRK', driver: 'TP-DRV', client: 'TP-CL', status: 'جاري التنفيذ', from_place_id: 'TP-CAI', to_place_id: 'TP-ALX', load_date: '2026-12-28', tons: 10 };

  // (١) عربية بلا مورد ⇒ ٤٠٠
  const _before = H.D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  const a = await H.call('POST', '/api/operations', { cookie: ck, body });
  const _after = H.D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  ok(_after === _before, 'ومفيش نقلة اتسجلت (عدد النقلات ' + _before + ' ⇒ ' + _after + ')', _after);
  const aTxt = String(a.body);
  ok(a.status === 400, 'عربية بلا مورد ⇒ ٤٠٠ (مش ٢٠٠)', a.status + ' ' + aTxt.slice(0, 160));
  ok(/مورد|الجهة المشغّلة/.test(aTxt), 'الرسالة بتقول إن المورد (الجهة المشغّلة) ناقص', aTxt.slice(0, 200));

  // (٢) بعد ربط المورد ⇒ ٢٠٠
  H.D.db.prepare("UPDATE trucks SET supplier='TP-SUP' WHERE code='TP-TRK'").run();
  try { H.D.bump(); } catch (e) {}
  const b = await H.call('POST', '/api/operations', { cookie: ck, body });
  ok(b.status === 200, 'بعد ربط المورد ⇒ ٢٠٠', b.status + ' ' + String(b.body).slice(0, 160));


  // (٣) مسار التعديل: تغيير عربية نقلة موجودة لعربية من غير مورد ⇒ ٤٠٠ والعربية ماتتغيرش
  H.ins('trucks', { code: 'TP-TRK2', head_plate: 'ط ب 2', type: 'تريلا', status: 'متاحة', owner1: 'TP-OWN', license_owner_name: 'مالك كامل', insurance_exp: '2027-12-31', head_exp: '2027-12-31', gps_no: 'G8', created_at: now });
  for (const k of ['إثبات ملكية', 'صورة العربية — أمامي']) {
    H.ins('attachments', { entity: 'trucks', ref_code: 'TP-TRK2', kind: k, name: 'p.jpg', mime: 'image/jpeg', size: 900, stored: 'tp4.jpg', review: 'معتمد', created_at: now });
    const a = H.D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND ref_code='TP-TRK2' AND kind=?").get(k);
    if (a) H.ins('docscore_approvals', { entity: 'trucks', ref_code: 'TP-TRK2', attachment_id: a.id, kind: k, by: 'admin', state: 'معتمد', at: now });
  }
  let opCode = null; try { opCode = JSON.parse(b.body).code || null; } catch (e) {}
  const _truckBefore = opCode ? (H.D.db.prepare('SELECT truck FROM operations WHERE code=?').get(opCode) || {}).truck : null;
  if (opCode) { H.D.db.prepare("UPDATE operations SET status='جاري التنفيذ' WHERE code=?").run(opCode); try { H.D.bump(); } catch (e) {} }
  const _cntBefore = H.D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  const c = await H.call('PUT', '/api/operations/' + opCode, { cookie: ck, body: { truck: 'TP-TRK2' } });
  const _truckAfter = (H.D.db.prepare('SELECT truck FROM operations WHERE code=?').get(opCode) || {}).truck;
  const _cntAfter = H.D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  ok(c.status === 400 && /مورد/.test(String(c.body)), 'تعديل العربية لعربية من غير مورد ⇒ ٤٠٠', c.status + ' ' + String(c.body).slice(0, 140));
  ok(_truckAfter === _truckBefore, 'والعربية في القاعدة ماتغيرتش (' + _truckBefore + ' ⇒ ' + _truckAfter + ')', _truckAfter);
  ok(_cntAfter === _cntBefore, 'وعدد النقلات زي ما هو (' + _cntBefore + ' ⇒ ' + _cntAfter + ')', _cntAfter);

  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
