'use strict';
// test/geofence-1229.test.js — GEOFENCE-ENTRY-EXIT-ALERT: منطق المسافة والكشف (٣٠ ديسمبر ٢٠٢٦)
// الجزء النقي: المسافة · أقرب منطقة · الدخول والخروج · الرفرفة · مدة البقاء.
const G = require('../geofence');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

// ---------- المسافة ----------
ok('نفس النقطة = صفر', G.distanceMeters(30, 31, 30, 31) === 0, G.distanceMeters(30, 31, 30, 31));
const d1 = G.distanceMeters(30.0, 31.0, 30.001, 31.0);            // ~111 متر
ok('٠٫٠٠١ درجة عرض ≈ ١١١ م', d1 > 105 && d1 < 118, d1);
const d2 = G.distanceMeters(30.0, 31.0, 30.0, 31.001);            // ~96 متر عند خط عرض ٣٠
ok('٠٫٠٠١ درجة طول عند ٣٠ ≈ ٩٦ م', d2 > 90 && d2 < 102, d2);

// ---------- أقرب منطقة ----------
const zones = [
  { code: 'PORT', name_ar: 'ميناء', lat: 31.2, lng: 29.9, radius_m: 500 },
  { code: 'FACT', name_ar: 'مصنع', lat: 30.0, lng: 31.0, radius_m: 200 },
];
ok('نقطة جوه المصنع', (G.zoneAt({ lat: 30.0005, lng: 31.0 }, zones) || {}).code === 'FACT', G.zoneAt({ lat: 30.0005, lng: 31.0 }, zones));
ok('نقطة بره الكل = null', G.zoneAt({ lat: 29.0, lng: 30.0 }, zones) === null, G.zoneAt({ lat: 29.0, lng: 30.0 }, zones));
ok('النقطة على الحد بالظبط جوه', (G.zoneAt({ lat: 30.0 + 200 / 111320, lng: 31.0 }, zones) || {}).code === 'FACT', null);
ok('إحداثيات ناقصة = null', G.zoneAt({ lat: 'x' }, zones) === null, null);
// منطقتين متداخلتين → الأقرب نسبةً لنصف قطره
const two = [
  { code: 'BIG', lat: 30, lng: 31, radius_m: 1000 },
  { code: 'SMALL', lat: 30.0005, lng: 31, radius_m: 100 },
];
ok('المتداخلة: الأقرب نسبةً لنصف القطر بتفوز', (G.zoneAt({ lat: 30.0005, lng: 31 }, two) || {}).code === 'SMALL', G.zoneAt({ lat: 30.0005, lng: 31 }, two));

// ---------- الدخول والخروج ----------
const z = [{ code: 'Z1', name_ar: 'مخزن', lat: 30.0, lng: 31.0, radius_m: 200 }];
const mPerDegLat = 111320;
const atMeters = (m, ts) => ({ lat: 30.0 + m / mPerDegLat, lng: 31.0, ts });
const pts = [atMeters(900, 1000), atMeters(150, 1100), atMeters(50, 1200), atMeters(600, 1300), atMeters(900, 1400)];
const res = G.detectCrossings(pts, z, {});
ok('دخول واحد وخروج واحد', res.counts.entry === 1 && res.counts.exit === 1, res.counts);
ok('الحدث الأول دخول', res.events[0].kind === 'ENTRY', res.events[0]);
ok('الحدث التاني خروج', res.events[1].kind === 'EXIT', res.events[1]);
ok('وقت الدخول = وقت النقطة اللي دخلت', res.events[0].ts === 1100, res.events[0].ts);
ok('مسافة الدخول مسجلة', res.events[0].distance_m > 140 && res.events[0].distance_m < 160, res.events[0].distance_m);
ok('العربي والإنجليزي في الحدث', res.events[0].kind_ar === 'دخول' && res.events[0].kind_en === 'Entry', res.events[0]);

// ---------- الرفرفة (hysteresis) ----------
// نقطة على ٢١٠ م (بره ٢٠٠ وجوه ٢٢٠) والعربية جوه → ما تعتبرش خروج
const flick = [atMeters(100, 1000), atMeters(210, 1100), atMeters(150, 1200)];
const rf = G.detectCrossings(flick, z, {});
ok('الرفرفة ما عملتش خروج', rf.counts.exit === 0, rf.counts);
ok('الدخول اتسجل مرة واحدة', rf.counts.entry === 1, rf.counts);
const reallyOut = G.detectCrossings([atMeters(100, 1000), atMeters(260, 1100)], z, {});
ok('بعد ٢٢٠ م = خروج فعلي', reallyOut.counts.exit === 1, reallyOut.counts);

// ---------- مدة البقاء ----------
const dwell = [atMeters(900, 1000), atMeters(100, 1010), atMeters(900, 1020), atMeters(100, 1030), atMeters(100, 1400)];
const dw = G.detectCrossings(dwell, z, { min_dwell_seconds: 60 });
ok('بالبقاء ٦٠ث: دخول واحد بس (الزيارة القصيرة اتلغت)', dw.counts.entry === 1 && dw.counts.exit === 0, dw.counts);
ok('الدخول المسجل هو اللي فضل ٣٧٠ث', dw.events.length === 1 && dw.events[0].ts === 1030, dw.events.map((e) => e.ts));

// ---------- حالات حدّية ----------
ok('مفيش نقاط = مفيش أحداث', G.detectCrossings([], z, {}).counts.events === 0, null);
ok('مفيش مناطق = مفيش أحداث', G.detectCrossings(pts, [], {}).counts.events === 0, null);
ok('نقاط مش مرتبة بتترتب بالوقت', G.detectCrossings([atMeters(150, 1200), atMeters(900, 1000)], z, {}).events[0].kind === 'ENTRY', null);
ok('نقطة بإحداثيات غلط بتتشال', G.detectCrossings([{ lat: 'x', lng: 31, ts: 1 }], z, {}).points === 0, null);
ok('العدد في counts.per_zone', G.detectCrossings(pts, z, {}).counts.per_zone.Z1 === 2, G.detectCrossings(pts, z, {}).counts.per_zone);

if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
console.log('GEOFENCE-ENTRY-EXIT-ALERT — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
