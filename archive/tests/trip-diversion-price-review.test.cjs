'use strict';
// بند TRIP-DIVERSION-PRICE-REVIEW — مراجعة السعر:
//   كل تحويلة مفتوحة بتحوّل النقلة لـ«مراجعة سعر»، والقايمة بتفضل فيها لحد ما تتنفذ
//   أو تترفض وتتقفل، والفرق (سعر ومسافة) ظاهر للمراجع.
//   node test/trip-diversion-price-review.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create, REVIEW } = require('../../archive/diversions.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } };

function boot() {
  const db = new DatabaseSync(':memory:');
  const dv = create({ db, now: () => '2026-12-28T11:00:00.000Z', audit: () => {} });
  dv.ensure();
  return { db, dv };
}

const mk = (op, newTo, extra) => Object.assign({ op_code: op, from_place: 'الإسكندرية', to_place: 'القاهرة', new_to: newTo,
  reason: 'تحويل بسبب ظروف الطريق', old_distance_km: 220, new_distance_km: 260 }, extra || {});

// ١) المراجعة بتتفتح بالتحويلة وبتفضل مفتوحة لحد التنفيذ
{
  const { dv } = boot();
  const r = dv.request('C1', mk('OP-4001', 'طنطا'), 'c1');
  let q = dv.reviewQueue();
  ok(q.length === 1 && q[0].review_state === REVIEW.OPEN, 'المراجعة مفتوحة بعد الطلب', String(q.length));
  dv.price('C1', r.id, { old_price: 8000, new_price: 9200 }, 'ops1');
  ok(dv.reviewQueue().length === 1, 'التسعير مايقفلش المراجعة — لسه محتاجة موافقة وتنفيذ');
  dv.approve('C1', r.id, 'client1');
  ok(dv.reviewQueue().length === 1, 'الموافقة ما تقفلش المراجعة لوحدها');
  dv.apply('C1', r.id, 'ops1');
  ok(dv.reviewQueue().length === 0, 'التنفيذ بيقفل المراجعة');
  ok(dv.reviewOf('OP-4001').review_state === REVIEW.CLOSED, 'حالة النقلة بقت مقفولة', dv.reviewOf('OP-4001').review_state);
}

// ٢) قايمة المراجعة بتعرض الفرق المالي والمسافة عشان المراجع يقرر
{
  const { dv } = boot();
  const r = dv.request('C1', mk('OP-4002', 'المنصورة'), 'c1');
  dv.price('C1', r.id, { old_price: 8000, new_price: 10500 }, 'ops1');
  const q = dv.reviewQueue()[0];
  ok(q.new_price === 10500 && q.old_price === 8000 && q.delta === 2500, 'الفرق المالي ظاهر في المراجعة', q.delta);
  ok(q.delta_km === 40, 'فرق المسافة ظاهر في المراجعة', String(q.delta_km));
  ok(q.source === 'client' && q.party_code === 'C1', 'مصدر التحويلة والطرف ظاهرين');
  ok(q.status === 'معروض', 'حالة الطلب ظاهرة للمراجع', q.status);
}

// ٣) فلتر المصدر: بلاغات السائق لوحدها
{
  const { dv } = boot();
  dv.request('C1', mk('OP-4003', 'طنطا'), 'c1');
  dv.driverReport('C1', mk('OP-4004', 'المنيا', { reporter: 'سواق ٧' }), 'drv');
  const all = dv.reviewQueue();
  const drv = dv.reviewQueue({ source: 'driver' });
  ok(all.length === 2, 'النقلة والبلاغ في المراجعة', String(all.length));
  ok(drv.length === 1 && drv[0].op_code === 'OP-4004', 'فلتر بلاغات السائق شغال', JSON.stringify(drv.map((x) => x.op_code)));
  ok(drv[0].reporter === 'سواق ٧', 'اسم السائق ظاهر في المراجعة');
}

// ٤) التحويلة المرفوضة: النقلة ما بتتنفذش، والمراجعة بتفضل مفتوحة لحد ما حد يقرر
{
  const { dv } = boot();
  const r = dv.request('C1', mk('OP-4005', 'طنطا'), 'c1');
  dv.reject('C1', r.id, 'مش موافق على التحويل', 'client1');
  const rev = dv.reviewOf('OP-4005');
  ok(rev.diversion.status === 'مرفوض', 'الطلب مرفوض');
  ok(rev.review_state === REVIEW.OPEN, 'المراجعة لسه مفتوحة — محتاجة قرار تشغيل', rev.review_state);
}

// ٥) نقلة من غير أي تحويلة: مفيش مراجعة مفتوحة
{
  const { dv } = boot();
  const rev = dv.reviewOf('OP-9999');
  ok(rev.review_state === null && rev.diversion === null, 'نقلة بلا تحويل مالهاش مراجعة');
  ok(dv.reviewQueue().length === 0, 'القايمة فاضية');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
