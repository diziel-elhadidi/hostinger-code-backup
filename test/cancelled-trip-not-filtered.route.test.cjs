'use strict';
// CANCELLED-TRIP-NOT-FILTERED — عدّاد نقلات العربية في قايمة الرخصة مايعدّش النقلات الملغاة.
//   العيب (ceb1a33b): الاستعلام كان بيعدّ كل عمليات العربية من غير فلتر حالة.
//   الإصلاح: 539fecef (opsfilter.active — فلتر واحد للملغاة).
//   القياس من الراوت الحقيقي GET /api/trucks/license-queue، مش من نص الـSQL.
//   node test/cancelled-trip-not-filtered.route.test.cjs
const N = require('./_named')('CANCELLED-TRIP-NOT-FILTERED');
const H = require('./_evharness').boot('cancelled');
const code = (x) => (typeof x === 'string' ? x : (x && x.code));

const truck = code(H.D.insert('trucks', { head_plate: 'CNL-1', type: 'تريلا', status: 'متاحة' }, 'test'));
const cl = code(H.D.insert('parties', { name: 'عميل نقلات', type: 'عميل مباشر', status: 'نشط' }, 'test'));
const of = code(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', date: '2026-12-20', tons: 20, qty_plan: 20, cargo: 'حديد' }, 'test'));
const op = (status, day) => H.D.insert('operations', { offer: of, client: cl, truck, status, start_date: day, c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test');
op('تم التسليم', '2026-12-20');
op('جاري التنفيذ', '2026-12-21');
op('ملغاة', '2026-12-22');
// البيانات مش وسم تجربة — العدّاد بيفلتر is_test=0 زي برود
H.db.prepare('UPDATE trucks SET is_test=0 WHERE code=?').run(String(truck));
H.db.prepare('UPDATE operations SET is_test=0 WHERE truck=?').run(String(truck));
H.db.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(String(of));
H.D.bump();

(async () => {
  const ck = H.sess(H.user('ops1', 'operations'));
  const r = await H.call('GET', '/api/trucks/license-queue', { cookie: ck });
  const rows = (r.json && r.json.rows) || [];
  const row = rows.find((x) => String(x.code) === String(truck));
  N.ok(r.status === 200 && !!row, 'قايمة الرخصة بترجع صف العربية', 'status=' + r.status + ' · ' + String(r.body || '').slice(0, 160));
  N.ok(!!row && Number(row.trips) === 2, 'عدّاد نقلات العربية = ٢ (الملغاة مش محسوبة)', row ? 'trips=' + row.trips : 'مفيش صف');
  try { H.server.close(); } catch (e) { }
  N.done();
})();
