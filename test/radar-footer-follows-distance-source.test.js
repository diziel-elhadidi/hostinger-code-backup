'use strict';
// test/radar-footer-follows-distance-source.test.js — فوتر الرادار بيتبع مصدر المسافة
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const RC = require(path.join(ROOT, 'public', 'radar-client.js'));
const base = { radius_km: 100, radii: [25, 100] };
const straight = RC.render(Object.assign({}, base, { trucks: [{ truck: 'T1', distance_km: 12.4, distance_kind: 'straight', approx: true, last: { age_min: 2, state: 'live' } }] }));
ok(/خط مستقيم \(تقريبي\) — مش مسافة الطريق/.test(straight), 'خط مستقيم: النص بيقول تقريبي', null);
const road = RC.render(Object.assign({}, base, { trucks: [{ truck: 'T1', distance_km: 41.7, distance_kind: 'road', approx: false, road_minutes: 38, last: { age_min: 2, state: 'live' } }] }));
ok(/مسافة الطريق الفعلية/.test(road), 'طريق: النص بيقول مسافة الطريق الفعلية', null);
ok(!/خط مستقيم/.test(road), 'ومابقاش فيه أي ذكر للخط المستقيم', null);
ok(/38 دقيقة للوصول/.test(road), 'ومعاها زمن الوصول', null);
const noKind = RC.render(Object.assign({}, base, { trucks: [{ truck: 'T1', distance_km: 12.4, last: { age_min: 2, state: 'live' } }] }));
ok(/خط مستقيم \(تقريبي\)/.test(noKind), 'من غير نوع معروف: النص الافتراضي التقريبي', null);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
