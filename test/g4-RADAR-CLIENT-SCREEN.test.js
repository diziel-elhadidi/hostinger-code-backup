'use strict';
// test/g4-RADAR-CLIENT-SCREEN.test.js — شاشة خريطة الرادار للعميل:
//   دوائر المسافة · متاحة الآن · أقرب شاحنة بالكيلو · آخر تحديث.
//   الفحص بينادي راوت /api/radar/client الحقيقي بحساب عميل.
const path = require('node:path');
const { ROOT, ok, done, src, tempDb } = require('./_g4');
const { D } = tempDb('radarclient');
const geoPath = require.resolve(path.join(ROOT, 'geo'));
require.cache[geoPath] = { id: geoPath, filename: geoPath, loaded: true, exports: { roadKm: async () => null } };
const R = require(path.join(ROOT, 'radar'));
D.db.prepare('INSERT INTO trucks(code,head_plate,type,tons,status,supplier,owner1,agent) VALUES(?,?,?,?,?,?,?,?)').run('T-3', 'P-3', 'جامبو', 22, 'متاحة', '', '', '');
D.db.prepare('INSERT INTO truck_positions(truck,lat,lng,acc,speed,ts,source,driver,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run('T-3', 30.02, 31.22, 12, 0, Date.now(), 'driver_app', null, '');
(async () => {
  let out = null;
  const ctx = {
    req: { url: '/api/radar/client?lat=30&lng=31&type=جامبو&radius_km=50' }, res: {},
    p: ['radar', 'client'], method: 'GET', u: { id: 3, role: 'portal', party: 'CL-1' },
    send: (res, code, body) => { out = { code, body }; }, readBody: async () => ({}),
    bad: (m) => { throw Object.assign(new Error(m), { status: 400 }); }, forbid: (m) => { throw Object.assign(new Error(m), { status: 403 }); },
  };
  const handled = await R.route(ctx);
  ok(handled === true && out && out.code === 200, 'RADAR-CLIENT-SCREEN · راوت العميل بيرد 200', out && out.code);
  const b = (out && out.body) || {};
  ok(Array.isArray(b.radii) && b.radii.length > 0, 'RADAR-CLIENT-SCREEN · دوائر المسافة جاية من الإعدادات (radii)', b.radii);
  ok(Array.isArray(b.types) && b.types.includes('جامبو'), 'RADAR-CLIENT-SCREEN · أنواع العربيات للخطوة الأولى', b.types);
  const t = (b.trucks || []).find((x) => x.truck === 'T-3');
  ok(!!t, 'RADAR-CLIENT-SCREEN · العربية الفاضية ظاهرة');
  ok(t && typeof t.distance_km === 'number', 'RADAR-CLIENT-SCREEN · أقرب شاحنة بالكيلو (distance_km)', t && t.distance_km);
  ok(t && t.last && typeof t.last.age_min === 'number', 'RADAR-CLIENT-SCREEN · آخر تحديث (age_min)', t && t.last && t.last.age_min);
  ok(t && t.last && t.last.state === 'live', 'RADAR-CLIENT-SCREEN · «متاحة الآن» من حالة الموقع (live)');
  ok(typeof b.count === 'number', 'RADAR-CLIENT-SCREEN · عدّاد النتائج', b.count);
  const UI = src('public/radar-client.js');
  ok(/radius|radii/.test(UI) && /circle/.test(UI), 'RADAR-CLIENT-SCREEN · الشاشة بترسم دوائر النطاق');
  ok(/age_min|آخر تحديث/.test(UI), 'RADAR-CLIENT-SCREEN · الشاشة بتعرض آخر تحديث');
  ok(/distance_km|كم/.test(UI), 'RADAR-CLIENT-SCREEN · الشاشة بتعرض المسافة بالكيلو');
  done('RADAR-CLIENT-SCREEN');
})();
