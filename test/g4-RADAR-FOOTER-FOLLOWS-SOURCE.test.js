'use strict';
// test/g4-RADAR-FOOTER-FOLLOWS-SOURCE.test.js — فوتر المسافة بيقول مصدرها:
//   «مسافة الطريق الفعلية» أو «خط مستقيم (تقريبي)». الفحص بينفّذ radar.withRoad الحقيقية.
const path = require('node:path');
const { ROOT, ok, done, src } = require('./_g4');
const R = require(path.join(ROOT, 'radar'));
const row = () => ({ truck: 'T-1', distance_km: 10, distance_kind: 'straight', approx: true, last: { lat: 30.1, lng: 31.2 } });
(async () => {
  const road = await R.withRoad({ roadKm: async () => ({ kind: 'road', km: 13.7, minutes: 22 }) }, [row()], { lat: 30, lng: 31 });
  ok(road[0].distance_kind === 'road' && road[0].approx === false, 'RADAR-FOOTER-FOLLOWS-SOURCE · مسافة الطريق الحقيقية بتغيّر النوع لـroad', road[0]);
  ok(road[0].straight_km === 10 && road[0].distance_km === 13.7, 'RADAR-FOOTER-FOLLOWS-SOURCE · الخط المستقيم محفوظ جنب مسافة الطريق');
  const fail = await R.withRoad({ roadKm: async () => null }, [row()], { lat: 30, lng: 31 });
  ok(fail[0].distance_kind === 'straight' && fail[0].approx === true, 'RADAR-FOOTER-FOLLOWS-SOURCE · فشل المحرك = خط مستقيم معلَّم تقريبي (مفيش أرقام مخترعة)');
  const UI = src('public/radar-client.js');
  ok(/مسافة الطريق الفعلية/.test(UI), 'RADAR-FOOTER-FOLLOWS-SOURCE · الفوتر فيه «مسافة الطريق الفعلية»');
  ok(/خط مستقيم \(تقريبي\)/.test(UI), 'RADAR-FOOTER-FOLLOWS-SOURCE · الفوتر فيه «خط مستقيم (تقريبي)»');
  ok(/distance_kind/.test(UI), 'RADAR-FOOTER-FOLLOWS-SOURCE · الفوتر بيختار من distance_kind اللي جاي من السيرفر');
  done('RADAR-FOOTER-FOLLOWS-SOURCE');
})();
