'use strict';
// test/uj-269-cap6-tracking-map.test.js — بند ٢٦٩ (UJ-CAP-6): خريطة مواقع عربيات الطلب.
//   node test/uj-269-cap6-tracking-map.test.js
const fs = require('node:fs'), path = require('node:path');
const S = require('./_ujseed');
const { D, op } = S('uj269');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const T = require('../track');

// ===== ١) نقاط موقع العربية بتتحفظ على النقلة =====
const now = Date.now();
const saved = T.savePoints(op, [
  { lat: 30.1000, lng: 31.2000, acc: 12, speed: 40, t: now - 60000 },
  { lat: 30.2000, lng: 31.3000, acc: 10, speed: 55, t: now - 10000 },
], {});
ok(saved === 2, 'نقطتين موقع اتحفظوا للنقلة', saved);

// ===== ٢) آخر موقع للعربية = اللي الخريطة بترسمه =====
const live = T.live(op, true, null);
ok(live && live.lat === 30.2 && live.lng === 31.3, 'آخر موقع بيرجع بإحداثياته', live && { lat: live.lat, lng: live.lng });
ok(live && live.state === 'live', 'الموقع «حي» لأنه حديث والنقلة شغالة', live && live.state);
ok(live && live.age_min != null, 'معاه عمر القراءة بالدقايق');

// ===== ٣) مسار العربية على الخريطة =====
const p = T.pathOf(op);
ok(Array.isArray(p) && p.length === 2 && p[1][0] === 30.2 && p[1][1] === 31.3, 'مسار العربية بيرجع نقاطه بالترتيب', p);

// ===== ٤) المسار بيغطي حالات النقلة الشغالة بس (زي الخريطة) =====
ok(Array.isArray(T.ACTIVE) && T.ACTIVE.includes('في الطريق') && T.ACTIVE.includes('تم التحميل'), 'الخريطة بتحسب النقلات الشغالة (جاري التنفيذ/تم التحميل/في الطريق)', T.ACTIVE);

// ===== ٥) المسار على السيرفر وشاشة الخريطة =====
const trackSrc = fs.readFileSync(path.join(__dirname, '..', 'track.js'), 'utf8');
ok(/p\[1\] === 'tracking'|'tracking'/.test(trackSrc), 'مسار /api/tracking موجود في موديول التتبع');
const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/function pageTracking/.test(ui), 'شاشة خريطة التتبع موجودة في الواجهة');
ok(/خريطة التتبع/.test(ui), 'الشاشة ظاهرة في القايمة باسم «خريطة التتبع»');
ok(/L\.circleMarker|L\.map\(/.test(ui), 'الخريطة بترسم علامات مواقع (Leaflet)');

// ===== ٦) النقلة المختارة ليها صفحة تتبع =====
ok(!!(live && (live.lat != null && live.lng != null)), 'النقلة ليها موقع يتعرض على الخريطة');

console.log('\n' + (fail ? '✗' : '✓') + ' 269 (UJ-CAP-6): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
