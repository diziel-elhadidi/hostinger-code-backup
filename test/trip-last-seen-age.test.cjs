'use strict';
// test/trip-last-seen-age.test.cjs — TRIP-LAST-SEEN-AGE (٢٥ ديسمبر ٢٠٢٦).
// المطلوب: كارت النقلة يقول «الموقع متوقف من X دقيقة» — /api/operations كان بيرجّع النقلة بلا عمر آخر موقع.
const H = require('./_ujops');
const { D } = H.boot('lastseen');
const t = H.harness();
const s = H.seed(D);
const L = require('../lastseen');
D.db.exec('CREATE TABLE IF NOT EXISTS truck_positions(truck TEXT PRIMARY KEY, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER, source TEXT, driver TEXT, updated_at TEXT)');
const now = Date.now();
D.db.prepare('INSERT INTO truck_positions(truck,lat,lng,ts,source) VALUES(?,?,?,?,?) ON CONFLICT(truck) DO UPDATE SET ts=excluded.ts, source=excluded.source').run(s.truck, 30.1, 31.4, now - 12 * 60000, 'driver');
const a = L.ageOf(s.truck, now);
t.ok(a.last_seen_age_min === 12, 'عمر آخر موقع = ١٢ دقيقة', a.last_seen_age_min);
t.ok(a.last_seen_stale === false && !!a.last_seen_at, 'موقع عمره ١٢ دقيقة مش متوقف', JSON.stringify(a));
const b = L.ageOf(s.truck, now + 20 * 60000);
t.ok(b.last_seen_age_min === 32 && b.last_seen_stale === true, 'بعد ٣٢ دقيقة الموقع متوقف', JSON.stringify(b));
const none = L.ageOf('TRUCK-NO-PING', now);
t.ok(none.last_seen_age_min === null && none.last_seen_stale === true, 'عربية بلا نبضة = مش حي (مش صفر)', JSON.stringify(none));
const row = L.decorate({ code: s.op, truck: s.truck });
t.ok(row.last_seen_age_min === 12 && row.code === s.op, 'الدالة بتضيف العمر على صف النقلة من غير ما تلمس باقي الحقول', JSON.stringify({ age: row.last_seen_age_min }));
const srv = H.read('server.js');
t.ok(/e === 'operations'[\s\S]{0,160}require\('\.\/lastseen'\)\.ageOf\(row\.truck\)/.test(srv), 'الراوت بيرجّع العمر على صف النقلة (visibleRow)', '');
t.done();
