'use strict';
// DEF-RADAR-01 — رادار الشريك: نبضة موقع جديدة من عربية من غير نقلة مفتوحة لازم تظهر.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok DEF-RADAR-01: ' + l); } else { fail++; console.log('x DEF-RADAR-01: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const iA = SRC.indexOf('const radarFresh = (dev, tp) => {');
const iB = SRC.indexOf('\n};', iA) + 3;
ok('دالة radarFresh موجودة في portal.js', iA > 0 && iB > iA);
const radarFresh = iA > 0 ? new Function(SRC.slice(iA, iB) + '\nreturn radarFresh;')() : null;
if (radarFresh) {
  const t0 = Date.parse('2026-12-25T09:00:00Z');
  ok('مفيش مصدرين → مفيش موقع', radarFresh(null, null) === null);
  ok('device_locs لوحده بيشتغل', radarFresh({ lat: 30, lng: 31, at: '2026-12-25T09:00:00Z' }, null).lat === 30);
  const only = radarFresh(null, { lat: 29, lng: 30, ts: t0 });
  ok('نبضة truck_positions لوحدها بقت تظهر (من غير نقلة مفتوحة)', only && only.lat === 29 && only.at === t0);
  ok('الأحدث بيفوز (truck_positions أحدث)', radarFresh({ lat: 30, lng: 31, at: '2026-12-25T09:00:00Z' }, { lat: 29, lng: 30, ts: t0 + 300000 }).lat === 29);
  ok('الأحدث بيفوز (device_locs أحدث)', radarFresh({ lat: 30, lng: 31, at: '2026-12-25T09:10:00Z' }, { lat: 29, lng: 30, ts: t0 }).lat === 30);
  ok('صف بايظ مش بيوقف النتيجة', radarFresh({ lat: 'x', lng: 31, at: '2026-12-25T09:00:00Z' }, { lat: 29, lng: 30, ts: t0 }).lat === 29);
}
ok('الرادار بيقرا truck_positions', /SELECT lat,lng,ts FROM truck_positions WHERE truck=\?/.test(SRC));
ok('القِدَم بيتقاس على الأحدث (10 دقايق)', /if \(!at \|\| \(now - at\) > FRESH\) continue;/.test(SRC));
console.log('g3a-DEF-RADAR-01: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
