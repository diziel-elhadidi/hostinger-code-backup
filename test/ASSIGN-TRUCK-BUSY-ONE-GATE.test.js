'use strict';
// ============================================================================
// test/ASSIGN-TRUCK-BUSY-ONE-GATE.test.js — ٢ يناير ٢٠٢٧
//   ASSIGN-TRUCK-BUSY-BYPASS: قاعدة «عربية واحدة = نقلة نشطة واحدة» كانت مكتوبة جوه مسار
//   إنشاء النقلة في server.js بس. مسار إسناد المالك/الوكيل (portal.js _assignOp) بيكتب على
//   operations من غير ما يعدّي عليها ⇒ نفس العربية تتحط على نقلتين نشطتين.
//   الإصلاح: الفحص بقى دالة واحدة في truckgate (busyWith/assertFree) بيستدعيها المسارين.
//
//   التيست بيشتغل على السيرفر الحقيقي وبيمشي على المسارين:
//     ١) مسار الإنشاء بيرفض العربية المشغولة (كان شغال — ضابط إننا مش كاسرينه).
//     ٢) مسار البوابة بيرفضها بنفس الرسالة والكود (كان بيعدّي ويكتب).
//     ٣) مفيش كتابة: النقلة التانية فضلت على عربيتها.
//     ٤) الضابط السالب: عربية فاضية مش بتترفض بسبب الازدواج.
//   التشغيل: node test/ASSIGN-TRUCK-BUSY-ONE-GATE.test.js
// ============================================================================
const H = require('./_evharness').boot('truckbusy');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : ''))); };
const d = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

H.ins('parties', { code: 'SUP-B1', name: 'مالك عربية', type: 'مورد', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('users', { id: 841, username: 'qa.owner1', name: 'مالك', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'SUP-B1' });
const adm = H.user('qa.busyadm', 'admin');
for (const [c, pl] of [['TRK-B1', 'ط ب ج 123'], ['TRK-B2', 'س ص ع 456'], ['TRK-B3', 'ق ر س 789']])
  H.ins('trucks', { code: c, head_plate: pl, supplier: 'SUP-B1', status: 'نشط', approval: 'معتمد', head_exp: d(40), insurance_exp: d(40), type: 'تريلا' });
for (const c of ['DRV-B1', 'DRV-B2']) H.ins('drivers', { code: c, name: 'سواق ' + c, supplier: 'SUP-B1', status: 'نشط', approval: 'معتمد', license_exp: d(40) });
H.ins('operations', { code: 'OP-BUSY-A', truck: 'TRK-B1', driver: 'DRV-B1', supplier: 'SUP-B1', status: 'جاري التنفيذ', start_date: d(-1), approval: 'معتمد', client_ok: 'موافق', driver_ok: 'نعم', owner_ok: 'نعم' });
H.ins('operations', { code: 'OP-BUSY-B', truck: 'TRK-B2', driver: 'DRV-B2', supplier: 'SUP-B1', status: 'جاري التنفيذ', start_date: d(3), approval: 'معتمد', client_ok: 'موافق', driver_ok: 'نعم', owner_ok: 'نعم' });
const CK = H.sess(841), CA = H.sess(adm);

(async () => {
  // ١) مسار الإنشاء (كان شغال)
  const create = await H.call('POST', '/api/operations', { cookie: CA, body: { truck: 'TRK-B1', driver: 'DRV-B1', supplier: 'SUP-B1', from_place_id: 'PL-001', to_place_id: 'PL-002', start_date: d(5) } });
  t('١) مسار الإنشاء بيرفض العربية المشغولة بكود TRIP_TRUCK_BUSY', create.status === 409 && (create.json || {}).code === 'TRIP_TRUCK_BUSY', create.json);

  // ٢) مسار إسناد المالك/الوكيل — ده اللي كان بيفوت
  const assign = await H.call('POST', '/api/portal/ops/OP-BUSY-B/assign', { cookie: CK, body: { truck: 'TRK-B1', driver: 'DRV-B1', change_reason: 'عطل في العربية التانية' } });
  const aj = assign.json || {};
  t('٢) ومسار البوابة بيرفض نفس العربية بنفس الكود', assign.status === 409 && aj.code === 'TRIP_TRUCK_BUSY', { status: assign.status, json: aj });
  t('٣) والرسالة بتسمّي العربية والنقلة الشاغلة والحالة', /TRK-B1/.test(String(aj.error || '')) && /OP-BUSY-A/.test(String(aj.error || '')) && /جاري التنفيذ/.test(String(aj.error || '')), aj.error);

  // ٣) مفيش كتابة
  const row = H.db.prepare('SELECT truck, driver FROM operations WHERE code=?').get('OP-BUSY-B');
  t('٤) والنقلة التانية فضلت على عربيتها (مفيش كتابة حصلت)', row.truck === 'TRK-B2' && row.driver === 'DRV-B2', row);

  // ٤) الضابط السالب: عربية فاضية مش بتترفض بسبب الازدواج
  const free = await H.call('POST', '/api/portal/ops/OP-BUSY-B/assign', { cookie: CK, body: { truck: 'TRK-B3', driver: 'DRV-B2', change_reason: 'تبديل عربية' } });
  t('٥) عربية فاضية مش بتترفض بسبب الازدواج (البوابة بتكمل لبواقي شروطها)', (free.json || {}).code !== 'TRIP_TRUCK_BUSY', { status: free.status, json: free.json });

  console.log('\nASSIGN-TRUCK-BUSY-ONE-GATE: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
