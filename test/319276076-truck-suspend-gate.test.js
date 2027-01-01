'use strict';
// ============================================================================
// test/319276076-truck-suspend-gate.test.js — وقف العربيات (قرار محمد ٣١ ديسمبر ٢٠٢٦ «ضيف» 319276076)
//   اللي بيتأكد (سلوك على السيرفر الحقيقي، مش فحص نص):
//   ١) المفردات: «موقوف» من قايمة حالات العربية، وليها شارة بلون مميز في شاشة العربيات
//   ٢) عربية موقوفة ⇒ إسناد نقلة مرفوض ٤٠٠ بالرسالة بالحرف «العربية موقوفة — راجع الوثائق»
//      (وقبل أي بوابة تانية — مش «نسبة التوثيق أقل من الحد»)
//   ٣) النقلة ما اتعدلتش، والرفض اتسجل في التدقيق بسبب (مش رفض صامت)
//   ٤) عربية متاحة ⇒ مسار الإسناد القديم ما اتغيرش (اختبار عدم انحدار)
//   ٥) تغيير الحالة لـ«موقوف» من الـAPI بينجح، وأي قيمة برّا القايمة تترفض
//   ٦) فلتر الشاشة بيرجّع الموقوفة
//   ٧) نقلة شغالة على عربية اتوقفت بعد الإسناد ما بتتقفلش في نص الطريق
//   الفيكستشر بيفصل بوابة التوثيق (docs_gate_min_trucks=0) عن اللي بيتقاس هنا: بوابة الوقف.
//   node test/319276076-truck-suspend-gate.test.js
// ============================================================================
const H = require('./_evharness').boot('trucksusp');
const D = H.D;
const M = require('../meta');
const TG = require('../truckgate');

(async () => {
  // ===== ١) المفردات والشارة =====
  const list = (M.FIXED && M.FIXED.truck_status) || [];
  H.ok('319276076 · «موقوف» من قايمة حالات العربية', list.indexOf('موقوف') >= 0, list.join(' · '));
  const badge = (M.entities.trucks && M.entities.trucks.badge_status) || {};
  H.ok('319276076 · شارة حالة العربية معرّفة لـ«موقوف»', !!badge['موقوف'], JSON.stringify(badge));
  H.ok('319276076 · لون «موقوف» مميز عن «متاحة» و«نشط» و«في عملية» و«في صيانة»',
    !!badge['موقوف'] && badge['موقوف'] !== badge['متاحة'] && badge['موقوف'] !== badge['نشط'] && badge['موقوف'] !== badge['في عملية'] && badge['موقوف'] !== badge['في صيانة'],
    JSON.stringify(badge));

  // بوابة التوثيق (docscore) مش موضوع الفحص ده — بنفصلها عشان الفحص يقيس بوابة الوقف لوحدها.
  D.setSetting('docs_gate_min_trucks', 0);

  const uid = H.user('adm-susp', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'CD-SUSP', name: 'عميل وقف', type: 'عميل', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'SP-SUSP', name: 'مالك وقف', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
  // تلات عربيات بنفس الورق السليم: الموقوفة هي الفرق الوحيد
  // TRUCK-TYPES-MATCH-SERVER (١ يناير ٢٠٢٧): كان هنا `type: 'قلاب'` — و«قلاب» **جسم** مش نوع،
  //   فـtypeGuard بيرفض العربية قبل أي بوابة، والتيست كان بيفشل ب٤٠٠ ويبان كأن بوابة الوقف بايظة.
  //   الأنواع المعتمدة تلاتة بس (truckunit.TYPES): جامبو · تريلا · جرار — والجسم في حقل الجسم.
  //   متحطّش جسم في خانة النوع تاني.
  const LIC = { head_exp: '2027-06-01', insurance_exp: '2027-03-01', approval: 'معتمد', supplier: 'SP-SUSP', type: 'جامبو', body: 'قلاب' };
  H.ins('trucks', Object.assign({ code: 'TR-SUSP', head_plate: 'س ص 7001', status: 'موقوف' }, LIC));
  H.ins('trucks', Object.assign({ code: 'TR-OK', head_plate: 'س ص 7002', status: 'متاحة' }, LIC));
  H.ins('trucks', Object.assign({ code: 'TR-OTHER', head_plate: 'س ص 7003', status: 'متاحة' }, LIC));
  const OP = { status: 'جاري التنفيذ', start_date: '2026-12-30', client: 'CD-SUSP', client_name: 'عميل وقف', c_cur: 'EGP', from_place: 'القاهرة', to_place: 'الإسكندرية' };
  H.ins('operations', Object.assign({ code: 'OP-SUSP-1', truck: 'TR-OTHER' }, OP));   // نقلة على عربية سليمة — هيتحول لعربية موقوفة
  H.ins('operations', Object.assign({ code: 'OP-SUSP-2' }, OP));                      // نقلة من غير عربية — هتتسند لعربية متاحة
  D.bump();

  // ===== ٢) عربية موقوفة ⇒ رفض بالرسالة بالحرف =====
  const r1 = await H.call('PUT', '/api/operations/OP-SUSP-1', { cookie, body: { truck: 'TR-SUSP' } });
  H.ok('319276076 · إسناد نقلة لعربية موقوفة ⇒ ٤٠٠', r1.status === 400, r1.status + ' · ' + String(r1.body).slice(0, 160));
  H.ok('319276076 · الرسالة بالحرف «العربية موقوفة — راجع الوثائق»', String((r1.json || {}).error || '') === TG.MSG, JSON.stringify(String((r1.json || {}).error || '')));

  // ===== ٣) النقلة ما اتعدلتش + سطر تدقيق =====
  const after1 = D.db.prepare('SELECT truck, status FROM operations WHERE code=?').get('OP-SUSP-1') || {};
  H.ok('319276076 · النقلة ما اتعدلتش بعد الرفض', String(after1.truck || '') === 'TR-OTHER' && String(after1.status || '') === 'جاري التنفيذ', JSON.stringify(after1));
  const aud = D.db.prepare("SELECT count(*) c FROM audit WHERE action='truck_suspended_assign_blocked' AND code='OP-SUSP-1'").get() || {};
  H.ok('319276076 · الرفض اتسجل في التدقيق بسبب (مش رفض صامت)', Number(aud.c) >= 1, 'audit=' + aud.c);

  // ===== ٤) عربية متاحة ⇒ نفس مسار الإسناد القديم (عدم انحدار) =====
  // سبب تغيير العربية مطلوب على مسار الحفظ (TRUCK-CHANGE-NEEDS-REASON) — الإسناد الأول داخل في نفس القاعدة
  const r2 = await H.call('PUT', '/api/operations/OP-SUSP-2', { cookie, body: { truck: 'TR-OK', change_reason: 'إسناد أول للعربية' } });
  H.ok('319276076 · عربية متاحة ⇒ الإسناد شغال (عدم انحدار)', r2.status === 200, r2.status + ' · ' + String(r2.body).slice(0, 160));
  const after2 = D.db.prepare('SELECT truck FROM operations WHERE code=?').get('OP-SUSP-2') || {};
  H.ok('319276076 · العربية اتكتبت على النقلة', String(after2.truck || '') === 'TR-OK', JSON.stringify(after2));

  // ===== ٦) فلتر الشاشة بيرجّع الموقوفة =====
  const fl = await H.call('GET', '/api/trucks?f.status=' + encodeURIComponent('موقوف'), { cookie });
  const rows = Array.isArray((fl.json || {}).rows) ? fl.json.rows : [];
  const codes = rows.map((r) => String(r.code));
  H.ok('319276076 · فلتر «موقوف» بيرجّع العربية الموقوفة', fl.status === 200 && codes.indexOf('TR-SUSP') >= 0, fl.status + ' · ' + codes.join(','));
  H.ok('319276076 · الفلتر ما بيرجّعش غير الموقوف', rows.length > 0 && rows.every((r) => String(r.status || '') === 'موقوف'), rows.map((r) => r.code + ':' + r.status).join(','));

  // ===== ٥) الحالة من الـAPI: «موقوف» تتقبل، وأي قيمة برّا القايمة تترفض =====
  const p1 = await H.call('PUT', '/api/trucks/TR-OK', { cookie, body: { status: 'موقوف' } });
  H.ok('319276076 · تغيير حالة العربية لـ«موقوف» من الـAPI بينجح', p1.status === 200, p1.status + ' · ' + String(p1.body).slice(0, 160));
  const st1 = D.db.prepare('SELECT status FROM trucks WHERE code=?').get('TR-OK') || {};
  H.ok('319276076 · الحالة اتكتبت «موقوف» في الجدول', String(st1.status || '') === 'موقوف', JSON.stringify(st1));
  const p2 = await H.call('PUT', '/api/trucks/TR-OK', { cookie, body: { status: 'معلّق' } });
  H.ok('319276076 · حالة برّا القايمة ⇒ مرفوضة', p2.status === 400 && /القائمة/.test(String((p2.json || {}).error || '')), p2.status + ' · ' + String((p2.json || {}).error || '').slice(0, 140));

  // ===== ٧) النقلة الجارية على عربية اتوقفت بعد الإسناد ما بتتقفلش =====
  //   البوابة بتحكم على الإسناد الجديد: إعادة حفظ النقلة على نفس العربية الموقوفة بيفضل شغال
  //   (زي licgate.truckAssignIssues) — وإلا كل نقلة شغالة على عربية اتوقفت كانت هتتقفل في نص الطريق.
  const r3 = await H.call('PUT', '/api/operations/OP-SUSP-2', { cookie, body: { notes: 'متابعة تشغيل' } });
  H.ok('319276076 · حفظ نقلة قائمة على نفس العربية الموقوفة ما بيتقفلش', r3.status === 200, r3.status + ' · ' + String(r3.body).slice(0, 160));
  const r4 = await H.call('PUT', '/api/operations/OP-SUSP-2', { cookie, body: { truck: 'TR-SUSP' } });
  H.ok('319276076 · تحويل نقلة لعربية موقوفة تانية ⇒ مرفوض بنفس الرسالة', r4.status === 400 && String((r4.json || {}).error || '') === TG.MSG, r4.status + ' · ' + String((r4.json || {}).error || '').slice(0, 140));

  H.done();
})();
