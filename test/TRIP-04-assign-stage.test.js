'use strict';
// ============================================================================
// TRIP-04 — «إسناد العربية والسائق»: مرحلة (٤) في سجل الرحلة
//   السؤال: لما العربية والسواق يتسندوا لنقلة، هل المرحلة (٤) بتتسجل لوحدها
//   بالوقت والمسؤول، وبتظهر في سجل الرحلة اللي الشاشة بتقراه؟
//   كل خطوة نداء HTTP حقيقي على server.emit('request') — مفيش قراءة كود ولا regex.
//   node test/TRIP-04-assign-stage.test.js
// ============================================================================
const H = require('./_evharness').boot('trip04');
const D = H.D;
const now = D.now();

const ADMIN = H.sess(H.user('t4_admin', 'admin', {}));
const OPS = H.sess(H.user('t4_ops', 'operations', { employee: 'EMP-T4' }));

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
  // ---------- ١) نقلة بعربية وسواق من أول لحظة (المسار الطبيعي) ----------
  const c1 = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-30', c_rate: 20000, s_rate: 15000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4', driver: 'DR-T4-A' } });
  ok(c1.status === 200, 'نقلة اتفتحت بعربية وسواق', S(c1));
  const op1 = (c1.json && (c1.json.code || (c1.json.row && c1.json.row.code))) || null;
  ok(!!op1, 'كود النقلة رجع من السيرفر', op1 || S(c1));
  if (!op1) return H.done(null, { pass: PASS.length });

  const s0 = await stagesOf(op1);
  ok(s0.status === 200, 'سجل الرحلة بيتقرا للنقلة', S(s0));
  const row0 = D.db.prepare('SELECT truck, driver, assigned_at, assigned_by FROM operations WHERE code=?').get(op1);
  ok(row0 && row0.truck === 'TR-T4' && row0.driver === 'DR-T4-A', 'العربية والسواق اتخزنوا على النقلة', row0 && row0.truck + ' / ' + row0.driver);
  ok(row0 && !!row0.assigned_at, 'وقت الإسناد اتختم لوحده (assigned_at)', row0 && row0.assigned_at);
  ok(row0 && !!row0.assigned_by, 'مين أسند العربية اتسجل (assigned_by)', row0 && row0.assigned_by);
  ok(!hasStage4(s0), 'قبل القبول: مرحلة (٤) مش مسجلة (النقلة لسه مستنية قبول)');
  ok(s0.json && s0.json.names && /إسناد/.test(String(s0.json.names['4'] || s0.json.names[4] || '')), 'اسم المرحلة (٤) اللي الشاشة بتعرضه = إسناد العربية والسواق', s0.json && s0.json.names && String(s0.json.names['4'] || ''));

  // ---------- ٢) القبول (٣) بيسجّل الإسناد (٤) لوحده ----------
  const acc = await H.call('POST', '/api/op-stages', { cookie: OPS, body: { code: op1, stage: 3, reason: 'قبول النقلة — إثبات TRIP-04' } });
  ok(acc.status === 200, 'مرحلة القبول (٣) اتسجلت', S(acc));
  const s1 = await stagesOf(op1);
  ok(hasStage4(s1), 'بعد القبول: مرحلة (٤) «إسناد العربية والسواق» ظهرت لوحدها', JSON.stringify((s1.json && s1.json.stages || []).map((x) => x.stage)));
  const st4 = ((s1.json && s1.json.stages) || []).find((x) => Number(x.stage || x.no || x.n || x.stage_no) === 4) || {};
  ok(/إسناد/.test(String(st4.reason || '')), 'المرحلة مسجلة بسبب «إسناد العربية والسواق»', String(st4.reason || '').slice(0, 60));
  ok(String(st4.by_user || st4.user || '') === String(row0 && row0.assigned_by), 'المرحلة باسم اللي أسند العربية', String(st4.by_user || st4.user || ''));
  ok(String(st4.event_at || st4.at || '') === String(row0 && row0.assigned_at), 'وقت المرحلة = وقت الإسناد المخزون', String(st4.event_at || st4.at || ''));

  // ---------- ٤) سواق مشغول على رحلة تانية ----------
  const c2 = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-31', c_rate: 21000, s_rate: 16000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4', driver: 'DR-T4-B' } });
  ok(c2.status !== 200, 'نفس السواق على رحلتين نشطين مرفوض', S(c2));
  const c2b = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-31', c_rate: 21000, s_rate: 16000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4-B', driver: 'DR-T4-B' } });
  const op2 = (c2b.status === 200 && c2b.json) ? (c2b.json.code || (c2b.json.row && c2b.json.row.code) || null) : null;
  ok(!!op2 && /^OP-/.test(String(op2)), 'نقلة تانية مفتوحة من غير تعارض', op2 || S(c2b));
  // ---------- ٥) عربية في الصيانة ----------
  const fix = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-T4-A', to_place_id: 'PL-T4-B', start_date: '2026-12-31', c_rate: 22000, s_rate: 17000, c_cur: 'EGP', s_cur: 'EGP', status: 'جاري التنفيذ', truck: 'TR-T4-FIX', driver: 'DR-T4-A' } });
  ok(fix.status !== 200 && /صيانة|خارج الخدمة/.test(String(fix.body || '')), 'عربية في الصيانة مرفوض إسنادها', S(fix));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
