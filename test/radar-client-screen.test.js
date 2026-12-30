'use strict';
// test/radar-client-screen.test.js — UJ-RADAR-CLIENT-SCREEN
// شاشة «خريطة الرادار» للعميل: دوائر المسافة · متاحة الآن · أقرب شاحنة بالكيلو · آخر تحديث.
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
let RC = null;
try { RC = require(path.join(ROOT, 'public', 'radar-client.js')); } catch (e) { RC = null; }
ok(!!RC && typeof RC.render === 'function', 'موديول شاشة الرادار موجود وبيصدّر render', RC && typeof RC.render);
if (!RC || typeof RC.render !== 'function') { console.log('\n0 ✓ / ' + fail + ' ✗'); process.exit(1); }
const data = {
  radius_km: 100, radii: [10, 50, 100], updated_min: 2,
  trucks: [
    { truck: 'TR-1', plate: 'ط س 1234', type: 'تريلا ستارة', distance_km: 12.4, last: { age_min: 2, state: 'live' } },
    { truck: 'TR-2', plate: 'ط ص 999', type: 'جامبو', distance_km: 88, last: { age_min: 95, state: 'stale', stale: true } },
  ],
};
const h = RC.render(data);
ok(/<svg/.test(h) && /خريطة الرادار/.test(h), 'فيها خريطة (SVG) بعنوان مفهوم', null);
ok((h.match(/stroke-dasharray/g) || []).length === 3, 'دوائر المسافة = عدد الأنصاف (٣)', (h.match(/stroke-dasharray/g) || []).length);
ok(/10 كم/.test(h) && /100 كم/.test(h), 'الأنصاف مكتوبة على الدوائر', null);
ok(/<b>1<\/b> متاحة الآن/.test(h), 'عدد المتاح الآن ظاهر (والقديمة مش محسوبة)', null);
ok(/12.4 كم/.test(h) && /أقرب شاحنة/.test(h), 'أقرب شاحنة بالكيلو', null);
ok(/آخر تحديث قبل 2 دقيقة/.test(h), 'آخر تحديث مكتوب بالوقت', null);
ok(/موقع قديم/.test(h), 'العربية اللي موقعها قديم معلّمة', null);
const iNear = h.indexOf('ط س 1234'), iFar = h.indexOf('ط ص 999');
ok(iNear > -1 && iFar > -1 && iNear < iFar, 'الترتيب بالأقرب أول', [iNear, iFar]);
const empty = RC.render({ radius_km: 50, radii: [10, 50], trucks: [] });
ok(/مفيش عربيات متاحة/.test(empty), 'نطاق فاضي = رسالة واضحة مش جدول فاضي', null);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
