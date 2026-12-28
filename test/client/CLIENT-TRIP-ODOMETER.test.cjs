'use strict';
// ============================================================================
// بند CLIENT-TRIP-ODOMETER — عدّاد مسافة النقلة
//   node test/client/CLIENT-TRIP-ODOMETER.test.cjs
//   بيثبت: المقطوعة = مجموع المسافات بين نقاط التتبع المتتالية، والإجمالي من مسافة
//   النقلة المتفق عليها (operations.distance_km)، والعدّاد بيقف عند الإجمالي ويكتب
//   تجاوز المسار — ومن غير أي أثر على الفلوس.
// ============================================================================
const H = require('../_evharness').boot('odometer');
const TR = require('../../track');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const near = (g, w, tol, l) => ok(Math.abs(Number(g) - Number(w)) <= tol, l, 'متوقع ~' + w + ' · طلع ' + g);

const OP = 'OP-ODOM-1';
H.ins('operations', { code: OP, status: 'في الطريق', distance_km: 20, client: 'CD-OD1' });

// نقطتين بفرق ٠٫١ درجة عرض ≈ ١١٫١٢ كم
const P1 = { operation: OP, lat: 30.0, lng: 31.0, acc: 10, speed: 60, ts: 1000, unverified: 0 };
const P2 = { operation: OP, lat: 30.1, lng: 31.0, acc: 10, speed: 60, ts: 2000, unverified: 0 };
H.ins('track_points', P1);
H.ins('track_points', P2);

// ---- ١) المقطوعة من النقاط والإجمالي من النقلة ----
const m1 = TR.odometerOf(OP);
near(m1.done_km, 11.12, 0.15, 'المقطوعة ≈ ١١٫١٢ كم من نقطتين');
ok(m1.total_km === 20, 'الإجمالي من operations.distance_km', m1.total_km);
near(m1.remaining_km, 8.88, 0.15, 'الباقي = الإجمالي − المقطوعة');
ok(m1.pct >= 55 && m1.pct <= 56, 'النسبة بين ٥٥٪ و٥٦٪', m1.pct);
ok(m1.over === false, 'مفيش تجاوز لسه');
ok(m1.points === 2, 'عدد النقاط ٢');

// ---- ٢) نقطة تالتة بتعدي الإجمالي: العدّاد يقف ويكتب تجاوز ----
H.ins('track_points', { operation: OP, lat: 30.2, lng: 31.0, acc: 10, speed: 60, ts: 3000, unverified: 0 });
const m2 = TR.odometerOf(OP);
ok(m2.over === true, 'التجاوز اتسجل');
ok(m2.pct === 100, 'النسبة اتقفلت على ١٠٠٪', m2.pct);
ok(m2.over_km > 2 && m2.over_km < 2.5, 'مقدار التجاوز ≈ ٢٫٢ كم', m2.over_km);
ok(m2.remaining_km === 0, 'الباقي صفر عند التجاوز', m2.remaining_km);
near(m2.done_km, 22.24, 0.2, 'المقطوعة الحقيقية ≈ ٢٢٫٢٤ كم');

// ---- ٣) الترتيب بالوقت مش بالإدخال ----
H.ins('track_points', { operation: OP, lat: 30.3, lng: 31.0, acc: 10, speed: 60, ts: 1500, unverified: 0 });
const m3 = TR.odometerOf(OP);
near(m3.done_km, 66.72, 0.3, 'النقطة المتأخرة إدخالًا اتقرت بترتيب وقتها (30.0→30.3→30.1→30.2)');

// ---- ٤) نقلة من غير نقاط ----
const m4 = TR.odometerOf('OP-ODOM-EMPTY');
ok(m4.done_km === 0 && m4.points === 0, 'نقلة من غير نقاط: صفر');

// ---- ٥) الإجمالي ممكن يتحدد صراحة من اللي بينادي (تجميد وقت الاتفاق) ----
const m5 = TR.odometerOf(OP, 50);
ok(m5.total_km === 50, 'الإجمالي اللي جاي من برّه بيكسب');
ok(m5.over === true, 'تجاوز على إجمالي ٥٠ لأن المقطوعة ٦٦٫٧٢');
near(m5.over_km, 16.72, 0.3, 'مقدار التجاوز على ٥٠ ≈ ١٦٫٧٢ كم');

// ---- ٦) العدّاد مسافات بس — مفيش أي حقل فلوس أو بيانات سواق ----
const keys = Object.keys(m1).join(',');
for (const bad of ['price', 'cost', 'commission', 'margin', 'insurance', 'driver', 'phone']) ok(!new RegExp(bad, 'i').test(keys), 'مفتاح ' + bad + ' مش موجود في العدّاد');

H.done();
process.exit(fails ? 1 : 0);
