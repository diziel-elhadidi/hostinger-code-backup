'use strict';
// test/g4-TRACK-TIMELINE-API-PLATE.test.js — رد الـAPI بتاع خط التتبع ما يطلّعش لوحة العربية
//   قبل «تم الاتفاق». الفحص على pubtrack.payload (اللي بيغذّي صفحة/رد التتبع).
const path = require('node:path');
const { ROOT, ok, done, tempDb } = require('./_g4');
const { D } = tempDb('trackplate');
const PT0 = require(path.join(ROOT, 'pubtrack'));
try { D.db.exec('CREATE TABLE IF NOT EXISTS track_points(id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)'); } catch (e) { }
// عرض لسه مااتفقش عليه (الحالة: مُرسل)
D.db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-7', 'CL-1', 'مُرسل');
D.db.prepare('INSERT INTO operations(code,offer,truck,status,track_no,driver) VALUES(?,?,?,?,?,?)').run('OP-7', 'OF-7', 'ABC-123', 'في الطريق', 'DZABCDEFGHJ2', 'DRV-7');
D.db.prepare('INSERT INTO drivers(code,name) VALUES(?,?)').run('DRV-7', 'أحمد محمد');
D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-7', 30.3, 31.6, Date.now());
const p = PT0.payload('DZABCDEFGHJ2');
ok(!!p, 'التتبع بيرد على الرقم');
const txt = JSON.stringify(p || {});
ok(!/ABC-123/.test(txt), 'TRACK-TIMELINE-API-PLATE · مفيش لوحة في رد التتبع قبل «تم الاتفاق»', { found: (txt.match(/ABC-123/g) || []).length, at: 'pubtrack.js:91 (out.driver.truck_plate)' });
ok(!/(truck_plate|plate)/.test(txt), 'TRACK-TIMELINE-API-PLATE · مفيش أي مفتاح لوحة في الرد قبل الاتفاق');
// ٢٩ ديسمبر ٢٠٢٦ — بند PUBLIC-TRACK-NO-LOCATION ألغى استثناء «تم الاتفاق»: الصفحة العامة
// بتعرض رقم الشحنة والموقع والحالة بس، ممنوع أي بيانات سواق أو عربية في أي حالة.
// (القرار الأقدم 282016341 كان بيسمح باللوحة بعد الاتفاق — اتلغى بالأحدث.)
D.db.prepare("UPDATE offers SET status='تم الاتفاق' WHERE code='OF-7'").run();
const p2 = PT0.payload('DZABCDEFGHJ2');
ok(!/ABC-123/.test(JSON.stringify(p2 || {})), 'TRACK-TIMELINE-API-PLATE · بعد «تم الاتفاق» اللوحة لسه محجوبة (PUBLIC-TRACK-NO-LOCATION)', JSON.stringify((p2 || {}).driver));
ok(!/أحمد/.test(JSON.stringify(p2 || {})), 'TRACK-TIMELINE-API-PLATE · اسم السواق مش بيظهر حتى بعد الاتفاق');
done('TRACK-TIMELINE-API-PLATE');
