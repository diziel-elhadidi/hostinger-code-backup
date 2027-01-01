'use strict';
// ============================================================================
// test/CLOSE-CHECKPOINT-THREE-ENTRIES.test.js — ٢ يناير ٢٠٢٧
//   CLOSE-STATUS-DECOUPLED — نقطة التفتيش بعد (٣) و(٤): أي إثبات تسليم من أي مدخل لازم يقفل
//   النقلة (closed_at). التيست بيمشي على **التلات مداخل** على نفس القاعدة:
//     ١) السواق   (`driver/pod` → pflow.pod)
//     ٢) المستلم  (لينك البوليصة → pflow.linkProof)
//     ٣) البورتال (pflow.pod مباشرة — المسار الأصلي، ضابط إننا مش كاسرينه)
//   وبيرصد كمان **الرقم**: كام نقلة قديمة `status='تم التسليم'` و`closed_at` فاضي (رقم، مش إصلاح).
//   التشغيل: node test/CLOSE-CHECKPOINT-THREE-ENTRIES.test.js
// ============================================================================
const H = require('./_evharness').boot('closecheck');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const REQ = { headers: { 'user-agent': 'test', 'x-forwarded-for': '127.0.0.1' }, socket: {} };

H.ins('parties', { code: 'CL-CK', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('users', { id: 901, username: 'qa.ck', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-CK' });
H.ins('drivers', { code: 'DRV-CK', name: 'سواق', user_id: 901, status: 'نشط', approval: 'معتمد' });
for (const c of ['OP-CK-1', 'OP-CK-2', 'OP-CK-3']) H.ins('operations', { code: c, driver: 'DRV-CK', client: 'CL-CK', truck: 'TRK-CK', status: 'تم التسليم', start_date: '2027-01-02', delivery_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', approval: 'معتمد', c_rate: 1000, tons: 5, c_cur: 'EGP' });
const CK = H.sess(901);

(async () => {
  // ١) السواق
  const r1 = await H.call('POST', '/api/driver/pod', { cookie: CK, body: { code: 'OP-CK-1', name: 'pod.png', data: PNG } });
  const c1 = H.db.prepare('SELECT closed_at FROM operations WHERE code=?').get('OP-CK-1');
  t('١) مدخل السواق: الرفع رد ٢٠٠ والنقلة اتقفلت', r1.status === 200 && !!c1.closed_at, { status: r1.status, closed_at: c1.closed_at });

  // ٢) المستلم من اللينك العام
  const B = require('../bol'), R = require('../bolrecv');
  const bol = B.issue({ opCode: 'OP-CK-2', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسوان' }, cargo: { desc: 'حديد', tons: 20 },
    truck: { plate: 'TRK-CK', driver: { name: 'سواق', phone: '01000000001', license_no: 'LIC-9' } },
    money: { client_total: 20000, supplier_total: 18000, admin3: 600 }, parties: { receiver: { name: 'شركة', phone: '01000000000' } } }, isTest: false }, 'tester');
  const link = R.create(bol.bol_no, 'ops.user');
  const rec = R.record(link.token, { name: 'أحمد المستلم', capacity: 'مدير مخزن' }, REQ);
  const c2 = H.db.prepare('SELECT closed_at FROM operations WHERE code=?').get('OP-CK-2');
  t('٢) مدخل المستلم: التسجيل نجح والنقلة اتقفلت', rec.ok === true && !!c2.closed_at, { ok: rec.ok, closed_at: c2.closed_at });

  // ٣) البورتال (الضابط: المسار الأصلي مااتكسرش)
  const PF = require('../pflow'); const EX = require('../extras');
  const p3 = PF.pod({ code: 'OP-CK-3', status: 'تم التسليم' }, 'client', 'qa.client', { name: 'pod.png', data: PNG }, (n, d) => EX.storeUpload(n, d, (m) => Object.assign(new Error(m), { status: 400 }), ['.png']));
  const c3 = H.db.prepare('SELECT closed_at, proof_by_role FROM operations WHERE code=?').get('OP-CK-3');
  t('٣) مدخل البورتال: لسه بيقفل النقلة (ضابط سالب)', p3.ok === true && !!c3.closed_at, { p3, c3 });

  // ٤) الرقم: الرحلات القديمة اللي «تم التسليم» وclosed_at فاضي
  const old = H.db.prepare("SELECT COUNT(*) n FROM operations WHERE status='تم التسليم' AND (closed_at IS NULL OR closed_at='')").get().n;
  t('٤) رصد الرقم: عدد النقلات القديمة المفتوحة بعد «تم التسليم» (رقم فقط، مش إصلاح)', typeof old === 'number', old);
  console.log('   → الرقم على قاعدة التيست: ' + old + ' (الرقم على برود لازم يتقري من قاعدة برود بنفس الاستعلام)');

  console.log('\nCLOSE-CHECKPOINT-THREE-ENTRIES: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
