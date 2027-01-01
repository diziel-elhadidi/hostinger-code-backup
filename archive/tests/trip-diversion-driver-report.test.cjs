'use strict';
// بند TRIP-DIVERSION-DRIVER-REPORT — بلاغ السائق من الطريق:
//   السائق بيبلّغ (طريق مقفول · كمين · تغيير تفريغ) بالسبب والمسافة، والبلاغ بيدخل نفس
//   المسار: تسعير ديزل ← موافقة العميل على السعر ← تنفيذ. السائق ما بيسعّرش وما بيعتمدش.
//   node test/trip-diversion-driver-report.test.cjs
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
  const audited = [];
  const dv = create({ db, now: () => '2026-12-28T10:00:00.000Z', audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }) });
  dv.ensure();
  return { db, dv, audited };
}

const report = { op_code: 'OP-3003', from_place: 'الإسكندرية', to_place: 'أسيوط', new_to: 'المنيا',
  reason: 'الطريق الصحراوي مقفول بسبب حادث — السائق حوّل على المنيا', reporter: 'سواق ١٢',
  old_distance_km: 420, new_distance_km: 380 };

// ١) البلاغ بيتسجل بمصدره وبمين بلّغ
{
  const { dv, audited } = boot();
  const r = dv.driverReport('C1', report, 'drv12');
  ok(r.source === SOURCE.DRIVER, 'المصدر بلاغ سائق', r.source);
  ok(r.reporter === 'سواق ١٢', 'اسم السائق متسجل', r.reporter);
  ok(r.status === 'مطلوب' && r.review_state === 'مراجعة سعر', 'البلاغ دخل مراجعة السعر', r.status + '/' + r.review_state);
  ok(r.delta_km === -40, 'فرق المسافة بالسالب (أقصر ٤٠ كم)', String(r.delta_km));
  ok(audited.some((x) => x.action === 'diversion_driver_report'), 'البلاغ اتسجل في التدقيق بفعله الخاص');
}

// ٢) بلاغ من غير اسم السائق مرفوض
{
  const { dv } = boot();
  throws(() => dv.driverReport('C1', Object.assign({}, report, { reporter: '' }), 'drv'), 'بلاغ من غير اسم السائق مرفوض', 400);
  throws(() => dv.driverReport('C1', Object.assign({}, report, { reason: 'زحمة' }), 'drv'), 'بلاغ بسبب قصير مرفوض', 400);
  throws(() => dv.driverReport('C1', Object.assign({}, report, { new_to: 'أسيوط' }), 'drv'), 'بلاغ بنفس مكان التفريغ مرفوض', 400);
}

// ٣) السائق ما بيسعّرش وما بيعتمدش — السعر والاعتماد عند ديزل والعميل
{
  const { dv } = boot();
  const r = dv.driverReport('C1', report, 'drv12');
  ok(r.new_price === null && r.approved_price === null, 'البلاغ مالوش سعر ولا اعتماد من نفسه');
  const p = dv.price('C1', r.id, { old_price: 20000, new_price: 18500 }, 'ops1');
  ok(p.status === 'معروض' && p.delta === -1500, 'ديزل سعّرت الفرق (−١٥٠٠)', String(p.delta));
  throws(() => dv.apply('C1', r.id, 'ops1'), 'مفيش تنفيذ قبل موافقة العميل على السعر', 409);
  dv.approve('C1', r.id, 'client1');
  const ap = dv.apply('C1', r.id, 'ops1');
  ok(ap.diversion.status === 'منفذ' && ap.trip_changes.distance_km === 380, 'البلاغ اتنفذ بعد موافقة العميل', JSON.stringify(ap.trip_changes));
}

// ٤) العميل بيرفض بلاغ السائق — النقلة ما بتتحركش
{
  const { dv } = boot();
  const r = dv.driverReport('C1', report, 'drv12');
  dv.price('C1', r.id, { old_price: 20000, new_price: 24000 }, 'ops1');
  const rej = dv.reject('C1', r.id, 'مش موافق على المسار ده', 'client1');
  ok(rej.status === 'مرفوض', 'العميل رفض البلاغ');
  throws(() => dv.apply('C1', r.id, 'ops1'), 'مفيش تنفيذ لبلاغ مرفوض', 409);
  const rev = dv.reviewOf('OP-3003');
  ok(rev.review_state === 'مراجعة سعر' && rev.diversion.status === 'مرفوض', 'المراجعة فضلت مفتوحة والبلاغ مرفوض', rev.review_state);
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
