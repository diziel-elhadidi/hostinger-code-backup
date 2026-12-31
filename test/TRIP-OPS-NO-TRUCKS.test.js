'use strict';
// ============================================================================
// TRIP-OPS-NO-TRUCKS — مكتب التشغيل شايف النقلة ومش شايف عربيتها.
//   الفحص بيقيس على السيرفر الحقيقي: موظف تشغيل (من غير lead) بيشوف النقلة غير المسندة
//   وعربيتها غير المسندة كمان — الاتنين بنفس القاعدة، مش واحد من غير التاني.
//   node test/TRIP-OPS-NO-TRUCKS.test.js
// ============================================================================
const H = require('./_evharness').boot('opsnotrucks');
const D = H.D;
const OPS = H.sess(H.user('ot_ops', 'operations', { employee: 'EMP-OT' }));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

H.ins('employees', { code: 'EMP-OT', name: 'موظف تشغيل', role: 'تشغيل', status: 'نشط', created_at: D.now() });
H.ins('trucks', { code: 'TR-OT', head_plate: 'ط ص TR-OT', type: 'تريلا ستارة', status: 'متاحة', approval: 'معتمد', created_at: D.now() });
H.ins('operations', { code: 'OP-OT-1', truck: 'TR-OT', driver: null, status: 'جاري التنفيذ', start_date: '2026-12-31', c_rate: 5000, s_rate: 4000, c_cur: 'EGP', s_cur: 'EGP', created_at: D.now() });
try { D.bump(); } catch (e) {}

const codes = (r, key) => ((r.json && (r.json[key] || r.json.rows || r.json)) || []).map((x) => String(x && x.code || ''));

(async () => {
  const ops = await H.call('GET', '/api/operations', { cookie: OPS });
  ok(ops.status === 200, 'شاشة النقلات بترد ٢٠٠ للمكتب', String(ops.status));
  ok(codes(ops, 'rows').includes('OP-OT-1') || String(ops.body || '').includes('OP-OT-1'), 'المكتب شايف النقلة غير المسندة');

  const trk = await H.call('GET', '/api/trucks', { cookie: OPS });
  ok(trk.status === 200, 'شاشة العربيات بترد ٢٠٠ للمكتب', String(trk.status));
  const list = codes(trk, 'rows');
  ok(list.includes('TR-OT') || String(trk.body || '').includes('TR-OT'), 'المكتب شايف عربية النقلة اللي شايفها', 'n=' + list.length);

  // الحارس لسه شغال: عربية مسندة لموظف تاني مش بتظهر لموظف من غير lead
  H.ins('trucks', { code: 'TR-OT-OTHER', head_plate: 'ط ص TR-OT-OTHER', type: 'تريلا ستارة', status: 'متاحة', approval: 'معتمد', ops_emp: 'EMP-OTHER', created_at: D.now() });
  try { D.bump(); } catch (e) {}
  const trk2 = await H.call('GET', '/api/trucks', { cookie: OPS });
  const list2 = codes(trk2, 'rows');
  ok(!list2.includes('TR-OT-OTHER'), 'عربية موظف تاني لسه مخفية (الحارس مش اتشال)', 'n=' + list2.length);

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
