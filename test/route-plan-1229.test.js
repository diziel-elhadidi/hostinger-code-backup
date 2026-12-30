'use strict';
// test/route-plan-1229.test.js — UJ-NEW-20: منطق المسار المخطط والفعلي (٣٠ ديسمبر ٢٠٢٦)
const R = require('../routeplan');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };
const mLat = 111320;
const at = (m, ts, lngOff) => ({ lat: 30.0 + m / mLat, lng: 31.0 + (lngOff || 0) / (mLat * Math.cos(30 * Math.PI / 180)), ts });

// ---------- مسافة نقطة عن قطعة ----------
ok('نقطة على القطعة = صفر', R.pointToSegmentMeters(at(500), at(0), at(1000)) < 1, R.pointToSegmentMeters(at(500), at(0), at(1000)));
ok('نقطة جانب القطعة ١٠٠م', Math.abs(R.pointToSegmentMeters(at(500, 0, 100), at(0), at(1000)) - 100) < 3, R.pointToSegmentMeters(at(500, 0, 100), at(0), at(1000)));
ok('نقطة ورا البداية بترجع للمسافة للبداية', Math.abs(R.pointToSegmentMeters(at(-200), at(0), at(1000)) - 200) < 3, R.pointToSegmentMeters(at(-200), at(0), at(1000)));

// ---------- قراءة الوقفات ----------
ok('وقفات JSON بأكواد', R.parseStops('["P2","P3"]').length === 2 && R.parseStops('["P2","P3"]')[1].code === 'P3', R.parseStops('["P2","P3"]'));
ok('وقفات بكائنات بإحداثيات', R.parseStops('[{"name":"سوق","lat":30.1,"lng":31.1}]')[0].lat === 30.1, R.parseStops('[{"name":"سوق","lat":30.1,"lng":31.1}]'));
ok('وقفات مش JSON = فاضي', R.parseStops('P2,P3').length === 0, R.parseStops('P2,P3'));
ok('وقفات فاضية', R.parseStops(null).length === 0 && R.parseStops('').length === 0, null);

// ---------- المسار المخطط ----------
const places = {
  P1: { code: 'P1', name: 'مخزن', lat: 30.0, lng: 31.0 },
  P2: { code: 'P2', name: 'سوق', lat: 30.0 + 1000 / mLat, lng: 31.0 },
  P3: { code: 'P3', name: 'ميناء', lat: 30.0 + 2000 / mLat, lng: 31.0 },
  PX: { code: 'PX', name: 'من غير إحداثيات' },
  FAR: { code: 'FAR', name: 'بعيد', lat: 30.1, lng: 31.0 },
};
const op = { code: 'OP-1', from_place_id: 'p1', to_place_id: 'P3', stops: '["P2","PX"]', distance_km: 30 };
const planned = R.buildPlanned(op, places, R.parseStops(op.stops));
ok('٤ نقاط في المخطط (تحميل + وقفتين + تنزيل)', planned.length === 4, planned.length);
ok('الترتيب: تحميل ثم وقفات ثم تنزيل', planned.map((w) => w.kind).join(',') === 'FROM,STOP,STOP,TO', planned.map((w) => w.kind));
ok('الكود اتكبر', planned[0].code === 'P1', planned[0].code);
ok('الوقفة اللي من غير إحداثيات متعلّمة', planned[2].has_coords === false, planned[2]);
ok('الاسم من places', planned[1].name === 'سوق', planned[1].name);

// ---------- الفعلي ----------
const path = R.pathSummary([at(0, 1000), at(1000, 2000), at(2000, 3000)]);
ok('عدد النقاط', path.points === 3, path.points);
ok('المسافة الفعلية ٢ كم', Math.abs(path.km - 2) < 0.05, path.km);
ok('مدة الرحلة ساعة', Math.abs(path.hours - 0.56) < 0.02, path.hours);
ok('النقاط بتترتب بالوقت', R.pathSummary([at(1000, 3000), at(0, 1000)]).path[0].ts === 1000, null);

// ---------- الوصول ----------
const wps = R.arrivals(path.path, planned, 200);
ok('التحميل وصل', wps[0].state === 'HIT' && wps[0].nearest_m < 5, wps[0]);
ok('الوقفة الأولى وصلت بوقتها', wps[1].state === 'HIT' && wps[1].arrived_ts === 2000, wps[1]);
ok('الوقفة من غير إحداثيات = NO_COORDS', wps[2].state === 'NO_COORDS', wps[2]);
ok('التنزيل وصل', wps[3].state === 'HIT' && wps[3].arrived_ts === 3000, wps[3]);
ok('نص القطر المحسوب ظاهر', wps[0].radius_m === 200, wps[0].radius_m);
const farPlanned = R.buildPlanned({ from_place_id: 'P1', to_place_id: 'FAR' }, places, []);
const wpsFar = R.arrivals(path.path, farPlanned, 200);
ok('وقفة بعيدة = MISSED', wpsFar[1].state === 'MISSED' && wpsFar[1].nearest_m > 8000, wpsFar[1]);

// ---------- الانحراف ----------
const devOn = R.deviation(path.path, planned, { tolerance_m: 500 });
ok('على الخط: انحراف صفر تقريبًا', devOn.max_m < 5, devOn.max_m);
const offPath = [at(0, 1000), at(1000, 2000, 3000), at(2000, 3000)];
const devOff = R.deviation(offPath, planned, { tolerance_m: 500 });
ok('٣ كم جانب = بره السُمك', devOff.over_tolerance >= 1 && devOff.max_m > 2500, devOff);
ok('أقصى انحراف مسجل', devOff.worst_at !== null, devOff.worst_at);

// ---------- المقارنة ----------
const cmp = R.compare(op, planned, path, { radius_m: 200, tolerance_m: 500 });
ok('المخطط ٢ كم تقريبًا', Math.abs(cmp.planned_km - 2) < 0.05, cmp.planned_km);
ok('المعلن من النقلة ظاهر', cmp.declared_km === 30, cmp.declared_km);
ok('الفرق بين الفعلي والمخطط', Math.abs(cmp.delta_km - (cmp.actual_km - cmp.planned_km)) < 0.01, cmp.delta_km);
ok('التغطية ٧٥٪ (٣ من ٤، واحد من غير إحداثيات)', cmp.coverage_pct === 75, cmp.coverage_pct);
ok('الحكم: على المخطط', cmp.verdict === 'ON_PLAN', cmp.verdict);
const cmpMiss = R.compare({ from_place_id: 'P1', to_place_id: 'FAR' }, farPlanned, path, { radius_m: 200, tolerance_m: 500 });
ok('الحكم: وقفة فاتت', cmpMiss.verdict === 'WAYPOINT_MISSED', cmpMiss.verdict);
// مسار وصل الوقفات كلها بس خرج جانب ٣ كم في النص → خروج عن المسار مش وقفة فاتت
const bulge = [at(0, 1000), at(500, 1500, 3000), at(1000, 2000), at(2000, 3000)];
const cmpOff = R.compare(op, planned, bulge, { radius_m: 200, tolerance_m: 500 });
ok('الحكم: خرج عن المسار', cmpOff.verdict === 'OFF_ROUTE', { verdict: cmpOff.verdict, missed: cmpOff.missed, over: cmpOff.deviation.over_tolerance });
ok('خرج عن المسار: الوقفات كلها متغطية', cmpOff.missed === 0, cmpOff.missed);
ok('مفيش نقاط = NO_POINTS', R.compare(op, planned, R.pathSummary([]), {}).verdict === 'NO_POINTS', null);
ok('بياخد مصفوفة نقاط كمان', R.compare(op, planned, [at(0, 1000), at(2000, 2000)], {}).actual_km > 0, null);

if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
console.log('UJ-NEW-20 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
