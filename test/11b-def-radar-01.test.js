'use strict';
// test/11b-def-radar-01.test.js — DEF-RADAR-01 (دفعة ١١-ب)
// العيب: رادار الشريك (portal/trucks/nearby) كان بيقرا آخر موقع من device_locs بس، بينما نبضة موقع السواق
// بتتحفظ في truck_positions (رادار العمليات). فنبضة جديدة من عربية من غير نقلة مفتوحة ما كانتش بتظهر في النتايج.
// الإصلاح: بنقرا المصدرين وناخد الأحدث، والقِدَم (١٠ دقايق) بيتقاس على الأحدث.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('const radarFresh = (dev, tp) => {');
const iB = SRC.indexOf('\n};', iA) + 3;
ok(iA > 0 && iB > iA, 'دالة radarFresh موجودة');
const radarFresh = iA > 0 ? new Function(SRC.slice(iA, iB) + '\nreturn radarFresh;')() : null;

if (radarFresh) {
  const t0 = Date.parse('2026-12-25T09:00:00Z');
  ok(radarFresh(null, null) === null, 'مفيش مصدرين → مفيش موقع');
  ok(radarFresh({ lat: 30, lng: 31, at: '2026-12-25T09:00:00Z' }, null).lat === 30, 'device_locs لوحده بيشتغل');
  const only = radarFresh(null, { lat: 29, lng: 30, ts: t0 });
  ok(only && only.lat === 29 && only.at === t0, 'نبضة truck_positions لوحدها بقت تظهر (ده العيب)');
  const newer = radarFresh({ lat: 30, lng: 31, at: '2026-12-25T09:00:00Z' }, { lat: 29, lng: 30, ts: t0 + 300000 });
  ok(newer.lat === 29, 'الأحدث بيفوز (truck_positions أحدث)');
  const older = radarFresh({ lat: 30, lng: 31, at: '2026-12-25T09:10:00Z' }, { lat: 29, lng: 30, ts: t0 });
  ok(older.lat === 30, 'الأحدث بيفوز (device_locs أحدث)');
  ok(radarFresh({ lat: 'x', lng: 31, at: '2026-12-25T09:00:00Z' }, { lat: 29, lng: 30, ts: t0 }).lat === 29, 'صف بايظ مش بيوقف النتيجة');
}

ok(/SELECT lat,lng,ts FROM truck_positions WHERE truck=\?/.test(SRC), 'الرادار بيقرا truck_positions');
ok(/const loc = radarFresh\(devLoc, tpLoc\);/.test(SRC), 'الاختيار بيمر على radarFresh');
ok(/if \(!at \|\| \(now - at\) > FRESH\) continue;/.test(SRC), 'قِدَم ١٠ دقايق لسه بيتقاس (على الأحدث)');

console.log('\n11b-def-radar-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
