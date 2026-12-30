'use strict';
// test/radar-trucks-as-dots.test.js — UJ-RADAR-TRUCKS-AS-DOTS
// العربيات نقط على الدواير بمسافتها واتجاهها. الدالة نقية وبترجّع إحداثيات،
// والتيست بيتحقق إن النقطة جوه الدايره الصح ومكانها بالزاوية الصح.
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const RC = require(path.join(ROOT, 'public', 'radar-client.js'));
ok(typeof RC.dots === 'function', 'في دالة نقية لل نقط (dots)', typeof RC.dots);
const data = { radius_km: 50, radii: [25, 50], trucks: [
  { truck: 'T-N', plate: 'شمال', distance_km: 12.5, heading: { deg: 0 }, last: { state: 'live' } },
  { truck: 'T-E', plate: 'شرق', distance_km: 40, heading: { deg: 90 }, last: { state: 'live' } },
  { truck: 'T-S', plate: 'قديم', distance_km: 10, heading: { deg: 180 }, last: { state: 'stale', stale: true } },
  { truck: 'T-NOPOS', plate: 'بلا موقع', distance_km: 5, last: null },
] };
const d = RC.dots(data);
ok(Array.isArray(d) && d.length === 3, 'نقطة لكل عربية ليها موقع (والمش ليها موقع مش بتترسم)', d.length);
const by = (k) => d.find((p) => p.truck === k);
const n = by('T-N'), e = by('T-E'), s = by('T-S');
ok(n && Math.abs(n.x - 150) < 1 && n.y < 150, 'شمال = فوق المركز', n && [n.x, n.y]);
ok(e && e.x > 150 && Math.abs(e.y - 150) < 1, 'شرق = يمين المركز', e && [e.x, e.y]);
ok(s && s.y > 150, 'جنوب = تحت المركز', s && [s.x, s.y]);
const r = (p) => Math.round(Math.hypot(p.x - 150, p.y - 150) * 10) / 10;
ok(n && Math.abs(r(n) - (12.5 / 50) * 138) < 1.5, 'بُعد النقطة عن المركز بمقياس النطاق (١٢.٥ من ٥٠)', n && r(n));
ok(n && n.ring_km === 25, '١٢.٥ كم جوه دايره ٢٥', n && n.ring_km);
ok(e && e.ring_km === 50, '٤٠ كم جوه دايره ٥٠', e && e.ring_km);
ok(s && s.stale === true, 'النقطة بتعرف إن العربية موقعها قديم', s && s.stale);
const html = RC.render(data);
ok((html.match(/<circle cx="[\d.]+" cy="[\d.]+" r="5"/g) || []).length === 3, 'النقط مرسومة فعلاً على الخريطة (٣)', (html.match(/r="5"/g) || []).length);
ok(/شمال/.test(html) && /شرق/.test(html), 'ومعاها أسماء اللوحات', null);
const far = RC.dots({ radius_km: 50, radii: [25, 50], trucks: [{ truck: 'X', distance_km: 300, heading: { deg: 0 }, last: { state: 'live' } }] });
ok(far[0] && far[0].outside === true && r(far[0]) <= 138.5, 'عربية بره النطاق بتتلزق على الحد ومعلّمة outside', far[0] && [far[0].outside, r(far[0])]);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
