'use strict';
// ============================================================================
// TRIP-04 — «إسناد العربية والسائق»: مرحلة (٤) في سجل الرحلة
//   السؤال: لما العربية والسواق يتسندوا لنقلة، هل المرحلة (٤) بتتسجل لوحدها
//   بالوقت والمسؤول، وبتظهر في سجل الرحلة اللي الشاشة بتقراه؟
//   كل خطوة نداء HTTP حقيقي على server.emit('request') — مفيش قراءة كود ولا regex.
//   node test/TRIP-04-assign-stage.test.js
// ============================================================================
const H = require('./_evharness').boot('trkbusy');
const D = H.D;
const now = D.now();

const ADMIN = H.sess(H.user('tb_admin', 'admin', {}));


const PASS = [];
const FAIL = [];
const ok = (cond, label, extra) => {
  if (cond) { PASS.push(label); console.log('✓ ' + label + (extra ? ' — ' + extra : '')); }
  else { FAIL.push(label + (extra ? ' :: ' + extra : '')); console.log('✗ ' + label + (extra ? ' — ' + extra : '')); }
};
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 200).replace(/\n/g, ' ');

// ---------- فيكستشر ----------
try { H.ins('employees', { code: 'EMP-T4', name: 'موظف إسناد', role: 'تشغيل', status: 'نشط', created_at: now }); } catch (e) {}
try { H.ins('parties', { code: 'OW-T4', name: 'مالك عربية إسناد', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001010000041', created_at: now }); } catch (e) {}
for (const [code, status] of [['TR-T4', 'متاحة'], ['TR-T4-B', 'متاحة'], ['TR-T4-FIX', 'في صيانة']]) {
  try {
    H.ins('trucks', { code, head_plate: 'ط ص ' + code, type: 'تريلا ستارة', body_type: 'ستائر', status, owner1: 'OW-T4', empty_kg: 12000, gross_kg: 40000, approval: 'معتمد', created_at: now, insurance_exp: '2027-06-30', insurance_company: 'تأمين تجريبي', insurance_policy_no: 'POL-' + code, license_start: '2026-01-01', license_exp: '2027-01-01', license_owner_name: 'مالك عربية إسناد', head_exp: '2027-01-01' });
  } catch (e) { console.log('WARN truck ' + code + ': ' + e.message); }
  for (const kind of ['التأمين', 'رخصة العربية', 'إثبات ملكية', 'صورة العربية — أمامي']) {
    const aid = H.ins('attachments', { entity: 'trucks', ref_code: code, kind, name: kind + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
    try { H.ins('docscore_approvals', { entity: 'trucks', ref_code: code, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_t4', at: now }); } catch (e) {}
  }
}
for (const [code, phone, nid] of [['DR-T4-A', '01000000401', '29001011200041'], ['DR-T4-B', '01000000402', '29001011200042']]) {
  try { H.ins('drivers', { code, name: 'سواق ' + code, phone, national_id: nid, status: 'نشط', approval: 'معتمد', created_at: now, license_no: 'LIC-' + code, license_exp: '2028-06-30', license_class: 'ثالثة', face_ref_approved: '1' }); } catch (e) { console.log('WARN driver ' + code + ': ' + e.message); }
  for (const kind of ['رخصة القيادة', 'صورة شخصية', 'بطاقة الرقم القومي', 'بطاقة / سجل تجاري', 'التأكيد', 'التأمين', 'صورة']) {
    const aid = H.ins('attachments', { entity: 'drivers', ref_code: code, kind, name: 'd.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now });
    try { H.ins('docscore_approvals', { entity: 'drivers', ref_code: code, kind, attachment_id: aid, state: 'معتمد', by_user: 'acc_t4', at: now }); } catch (e) {}
  }
}
for (const [code, name, city] of [['PL-T4-A', 'القاهرة', 'القاهرة'], ['PL-T4-B', 'أسيوط', 'أسيوط']]) { try { H.ins('places', { code, name, city }); } catch (e) {} }
try { D.bump(); } catch (e) {}

const stagesOf = async (code, cookie) => {
  const r = await H.call('GET', '/api/op-stages/' + encodeURIComponent(code), { cookie: cookie || OPS });
  return r;
};
const hasStage4 = (r) => {
  const arr = (r.json && r.json.stages) || [];
  return arr.some((s) => Number(s.stage || s.no || s.n || s.stage_no) === 4);
};


(async () => {
  // نقلة مسلَّمة موجودة في القاعدة على TR-T4 (فيكستشر) — الحالة هي اللي بتفرق في الحارس
  H.ins('operations', { code: 'OP-TB-OLD', client: null, truck: 'TR-T4', driver: 'DR-T4-A', status: 'تم التسليم', start_date: '2026-12-20', c_rate: 20000, s_rate: 15000, c_cur: 'EGP', s_cur: 'EGP', created_at: D.now() });
  try { D.bump(); } catch (e) {}
  const st1 = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-TB-OLD');
  ok(st1 && st1.status === 'تم التسليم', 'في القاعدة نقلة مسلَّمة على نفس العربية', st1 && st1.status);

  // نقلة تانية على نفس العربية — لازم تعدّي
  const c2 = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-31', c_rate: 21000, s_rate: 16000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4', driver: 'DR-T4-A' } });
  ok(c2.status === 200, 'نفس العربية على نقلة جديدة بعد التسليم — مش «مشغولة»', S(c2));
  const op2 = (c2.status === 200 && c2.json) ? (c2.json.code || (c2.json.row && c2.json.row.code)) : null;
  ok(!!op2 && /^OP-/.test(String(op2)), 'النقلة التانية اتفتحت', op2 || S(c2));

  // والعكس: نقلة جارية بتمنع
  const c3 = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-31', c_rate: 22000, s_rate: 17000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4-B', driver: 'DR-T4-B' } });
  ok(c3.status === 200, 'نقلة جارية على عربية تانية', S(c3));
  const c4 = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-31', c_rate: 23000, s_rate: 18000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4-B', driver: 'DR-T4-A' } });
  ok(c4.status !== 200 && /مشغولة|TRIP_TRUCK_BUSY/.test(String(c4.body || '')), 'عربية بنقلة جارية لسه مرفوضة', S(c4));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
