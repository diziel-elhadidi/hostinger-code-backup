'use strict';
// بند TRIP-DIVERSION-CLIENT-REQUEST — طلب التحويل من العميل:
//   العميل بيطلب، وديزل بتسعّر، والعميل **بيوافق على السعر الجديد**، وبعدين تتنفذ.
//   node test/trip-diversion-client-request.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create, SOURCE } = require('../../archive/diversions.js');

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
  const dv = create({ db, now: () => '2026-12-28T09:00:00.000Z', audit: () => {} });
  dv.ensure();
  return { db, dv };
}

const base = { op_code: 'OP-2002', from_place: 'الإسكندرية', to_place: 'القاهرة', new_to: 'طنطا',
  reason: 'المستلم طلب التفريغ في طنطا', old_distance_km: 220, new_distance_km: 260 };

// ١) المسار الكامل من ناحية العميل
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  ok(r.source === SOURCE.CLIENT && r.status === 'مطلوب', 'الطلب من العميل وبحالة مطلوب', r.source + '/' + r.status);
  const p = dv.price('C1', r.id, { old_price: 8000, new_price: 9400 }, 'ops1');
  ok(p.status === 'معروض' && p.delta === 1400, 'ديزل عرضت ٩٤٠٠ (فرق ١٤٠٠)', p.new_price + '/' + p.delta);
  throws(() => dv.apply('C1', r.id, 'ops1'), 'مفيش تنفيذ قبل موافقة العميل', 409);
  const a = dv.approve('C1', r.id, 'client1');
  ok(a.status === 'مقبول' && a.approved_price === 9400, 'العميل وافق على ٩٤٠٠', String(a.approved_price));
  const ap = dv.apply('C1', r.id, 'ops1');
  ok(ap.diversion.status === 'منفذ', 'اتنفذت بعد الموافقة');
  ok(ap.trip_changes.to_place === 'طنطا' && ap.trip_changes.distance_km === 260, 'النقلة اتغيرت بمسافتها الجديدة', JSON.stringify(ap.trip_changes));
}

// ٢) سعر جديد بعد الموافقة = موافقة جديدة مطلوبة
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  dv.price('C1', r.id, { old_price: 8000, new_price: 9400 }, 'ops1');
  dv.approve('C1', r.id, 'client1');
  const re = dv.price('C1', r.id, { old_price: 8000, new_price: 10200 }, 'ops1');
  ok(re.status === 'معروض' && re.approved_price === null, 'السعر الجديد شال الموافقة القديمة');
  throws(() => dv.apply('C1', r.id, 'ops1'), 'التنفيذ على سعر غير موافق عليه مرفوض', 409);
  ok(dv.approve('C1', r.id, 'client1').approved_price === 10200, 'موافقة جديدة على السعر الجديد');
}

// ٣) العميل بيرفض
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  dv.price('C1', r.id, { old_price: 8000, new_price: 12000 }, 'ops1');
  const rej = dv.reject('C1', r.id, 'السعر الجديد عالي', 'client1');
  ok(rej.status === 'مرفوض', 'الرفض بيتسجل');
  throws(() => dv.apply('C1', r.id, 'ops1'), 'مفيش تنفيذ لطلب مرفوض', 409);
}

// ٤) العميل مايعملش حاجة على طلب مش بتاعه
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  throws(() => dv.approve('C9', r.id, 'c9'), 'طرف تاني ما يوافقش', 404);
  throws(() => dv.request('C1', Object.assign({}, base, { op_code: 'OP-2002' }), 'c'), 'طلب تاني على نفس النقلة مرفوض', 409);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
