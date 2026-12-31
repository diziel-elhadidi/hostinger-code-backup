'use strict';
// OPS-EMP-UNASSIGNED — «موظف الأوبريشن مش بيتحفظ»: الحقل كان في الفورم بس الحفظ بيرمي القيمة.
//   الفحص بيمشي على المسار الحقيقي: حفظ العربية بموظف أوبريشن ثم قراءتها تاني من السيرفر.
//   node test/ops-emp-unassigned.test.cjs
const N = require('./_named')('OPS-EMP-UNASSIGNED');
const H = require('./_evharness').boot('opsemp');
(async () => {
  const cols = H.db.prepare("PRAGMA table_info('trucks')").all().map((r) => r.name);
  N.ok(cols.includes('ops_emp'), 'عمود ops_emp موجود على جدول العربيات', cols.filter((c) => /emp/.test(c)).join(','));
  // الحقل بياخد كود موظف (مش اسم حر) — فبنزرع موظف الأول
  H.ins('employees', { code: 'EMP-1', name: 'م. أحمد', role: 'أوبريشن', status: 'نشط', is_test: 0 });
  H.ins('trucks', { code: 'TR-EMP', head_plate: 'م و ١', type: 'نقلة', status: 'متاحة', is_test: 0, head_exp: '2030-01-01', insurance_exp: '2030-01-01', chassis: 'CH-1', motor: 'MO-1', brand: 'مرسيدس', year: 2020, tons: 30, supplier: 'OW-EMP' });
  H.ins('parties', { code: 'OW-EMP', name: 'مالك', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد', is_test: 0 });
  const ck = H.sess(H.user('emp_admin', 'admin', {}));
  const put = await H.call('PUT', '/api/trucks/TR-EMP', { cookie: ck, body: { ops_emp: 'EMP-1' } });
  N.ok(put.status === 200, 'حفظ العربية بالموظف نجح', put.status + ' ' + String(put.body).slice(0, 120));
  const row = H.db.prepare('SELECT ops_emp FROM trucks WHERE code=?').get('TR-EMP') || {};
  N.ok(String(row.ops_emp || '') === 'EMP-1', 'القيمة اتخزنت في الجدول مش اترمت', JSON.stringify(row));
  const get = await H.call('GET', '/api/trucks/TR-EMP', { cookie: ck });
  const j = (() => { try { return JSON.parse(get.body); } catch (e) { return {}; } })();
  const got = j.ops_emp != null ? j.ops_emp : (j.row && j.row.ops_emp);
  N.ok(String(got || '') === 'EMP-1', 'القراءة من السيرفر بترجع نفس الموظف', get.status + ' ' + String(got));
  N.done(null, { pass: 4 });
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(1); });
