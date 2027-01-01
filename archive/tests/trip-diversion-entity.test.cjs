'use strict';
// بند TRIP-DIVERSION — كيان التحويلة: طلب من العميل أو بلاغ من السائق، بالسبب ومين
// وامتى، وبيحدّث المسافة، وبيحوّل النقلة لـ«مراجعة سعر».
//   node test/trip-diversion-entity.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create, SOURCE, REVIEW } = require('../../archive/diversions.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } };
const throws = (fn, name, status) => {
  try { fn(); fail++; console.log('✗ ' + name + ' — مفيش رفض'); }
  catch (e) {
    if (status && e.status !== status) { fail++; console.log('✗ ' + name + ' — كود ' + e.status + ' مش ' + status + ': ' + e.message); return; }
    pass++; console.log('✓ ' + name + ' (' + e.message + ')');
  }
};

function boot() {
  const db = new DatabaseSync(':memory:');
  const audited = [];
  const clock = { t: '2026-12-28T09:00:00.000Z' };
  const dv = create({ db, now: () => clock.t, audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }) });
  dv.ensure();
  return { db, dv, audited, clock };
}

const base = { op_code: 'OP-1001', from_place: 'الإسكندرية', to_place: 'القاهرة', new_to: 'طنطا',
  reason: 'الطريق الزراعي مقفول — التفريغ اتحوّل لطنطا', old_distance_km: 220, new_distance_km: 260 };

// ١) الكيان بيحمل السبب ومين وامتى والمسافة
{
  const { dv, audited } = boot();
  const r = dv.request('C1', base, 'client1');
  ok(r.source === SOURCE.CLIENT, 'مصدر التحويلة متسجل (عميل)', r.source);
  ok(!!r.requested_at, 'وقت الطلب متسجل');
  ok(r.requested_by === 'client1', 'مين طلب متسجل', r.requested_by);
  ok(r.reason.includes('الطريق الزراعي'), 'السبب محفوظ');
  ok(r.old_distance_km === 220 && r.new_distance_km === 260 && r.delta_km === 40, 'المسافة قبل/بعد والفرق ٤٠ كم', r.delta_km);
  ok(audited.some((x) => x.action === 'diversion_request'), 'الطلب اتسجل في التدقيق');
}

// ٢) التحويلة بتحوّل النقلة لمراجعة سعر أول ما تتفتح
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  ok(r.review_state === REVIEW.OPEN, 'النقلة بقت في مراجعة سعر', r.review_state);
  const q = dv.reviewQueue();
  ok(q.length === 1 && q[0].op_code === 'OP-1001', 'التحويلة ظاهرة في قايمة المراجعة');
  ok(q[0].delta_km === 40, 'قايمة المراجعة فيها فرق المسافة', String(q[0].delta_km));
  const rev = dv.reviewOf('OP-1001');
  ok(rev.review_state === REVIEW.OPEN && rev.diversion.id === r.id, 'حالة المراجعة لنقلة معينة');
}

// ٣) المسافة والسبب والتحقق
{
  const { dv } = boot();
  throws(() => dv.request('C1', Object.assign({}, base, { old_distance_km: -5 }), 'c'), 'مسافة سالبة مرفوضة', 400);
  throws(() => dv.request('C1', Object.assign({}, base, { new_distance_km: 'abc' }), 'c'), 'مسافة مش رقم مرفوضة', 400);
  const r = dv.request('C1', Object.assign({}, base, { op_code: 'OP-1002', old_distance_km: undefined, new_distance_km: undefined }), 'c');
  ok(r.delta_km === null, 'من غير مسافات: مفيش فرق مخترع', String(r.delta_km));
  const r2 = dv.request('C1', Object.assign({}, base, { op_code: 'OP-1003', old_distance_km: 200, new_distance_km: 180 }), 'c');
  ok(r2.delta_km === -20, 'تحويلة بتقصّر المسافة بتبان بالسالب', String(r2.delta_km));
}

// ٤) مفيش تحويلتين مفتوحتين على نفس النقلة — من أي مصدر
{
  const { dv } = boot();
  dv.request('C1', base, 'client1');
  throws(() => dv.driverReport('C1', Object.assign({}, base, { new_to: 'المنصورة', reporter: 'سواق ١٢' }), 'drv'),
    'بلاغ سائق على نقلة فيها تحويلة مفتوحة مرفوض', 409);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
