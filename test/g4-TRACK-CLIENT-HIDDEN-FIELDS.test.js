'use strict';
// test/g4-TRACK-CLIENT-HIDDEN-FIELDS.test.js — ردود العميل في الرادار والتتبع ما فيهاش
//   سعر العربية ولا التأمين ولا تليفون السواق.
const path = require('node:path');
const { ROOT, ok, done, src, tempDb } = require('./_g4');
const { D } = tempDb('trackhidden');
const R = require(path.join(ROOT, 'radar'));
D.db.prepare('INSERT INTO trucks(code,head_plate,type,tons,status,supplier,owner1,agent) VALUES(?,?,?,?,?,?,?,?)').run('T-9', 'PLATE-9', 'ستائر', 18, 'متاحة', 'OWN-9', 'OWN-9', '');
D.db.prepare('INSERT INTO truck_positions(truck,lat,lng,acc,speed,ts,source,driver,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run('T-9', 30.1, 31.4, 15, 0, Date.now(), 'driver_app', 'DRV-9', '');
const radar = R.emptyTrucks({ hideIdentity: true, party: 'CL-1' });
const flat = (o, p = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v)) ? flat(v, p + k + '.') : [p + k]);
const keys = (arr) => [...new Set(arr.flatMap((x) => flat(x)))];
const bad = /(price|cost|rate|margin|commission|insur|تأمين|phone|mobile|whatsapp)/i;
const rk = keys(radar).filter((k) => bad.test(k));
ok(rk.length === 0, 'TRACK-CLIENT-HIDDEN-FIELDS · رد الرادار للعميل مفيهوش سعر/تأمين/تليفون', rk);
ok(!JSON.stringify(radar).match(/(price|insurance|phone)/i), 'TRACK-CLIENT-HIDDEN-FIELDS · مفيش قيم مالية/تليفون في نص الرد');

// التتبع العام
require(path.join(ROOT, 'pubtrack'));
try { D.db.exec('CREATE TABLE IF NOT EXISTS track_points(id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, lat REAL, lng REAL, acc REAL, speed REAL, ts INTEGER)'); } catch (e) { }
D.db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-9', 'CL-1', 'تم الاتفاق');
D.db.prepare('INSERT INTO operations(code,offer,truck,status,track_no,driver) VALUES(?,?,?,?,?,?)').run('OP-9', 'OF-9', 'T-9', 'في الطريق', 'DZABCDEFGHJK', 'DRV-9');
D.db.prepare('INSERT INTO drivers(code,name,phone) VALUES(?,?,?)').run('DRV-9', 'سيد إبراهيم', '01001234567');
D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-9', 30.2, 31.5, Date.now());
const PT = require(path.join(ROOT, 'pubtrack'));
const payload = PT.payload('DZABCDEFGHJK');
ok(!!payload && payload.code === 'OP-9', 'التتبع العام بيرد على رقم التتبع');
const pk = keys([payload]).filter((k) => /(price|cost|rate|margin|commission|insur|phone|mobile)/i.test(k));
ok(pk.length === 0, 'TRACK-CLIENT-HIDDEN-FIELDS · رد التتبع مفيهوش سعر/تأمين/تليفون', pk);
ok(!JSON.stringify(payload).includes('01001234567'), 'TRACK-CLIENT-HIDDEN-FIELDS · تليفون السواق مش في رد التتبع');
// قاعدة main (٢٨ ديسمبر): تليفون السواق ممنوع يطلع في أي رد للعميل — مش «بعد القبول» ولا بصلاحية
const P = src('portal.js');
ok(!/s\.driver_phone = _ok \? String\(d\.phone\)/.test(P), 'TRACK-CLIENT-HIDDEN-FIELDS · مفيش تعيين لرقم السواق في رد العميل', { at: 'portal.js:646-651' });
ok(/s\.driver_phone = null;/.test(P) && /s\.driver_phone_available = false;/.test(P), 'TRACK-CLIENT-HIDDEN-FIELDS · الرقم مقفول صريح في رد العميل (حتى بصلاحية driver_phone)');
// مسح أرقام موبايل مصرية في أي رد عميل بنقدر نبنيه
const eg = /(\+?20|0)1[0125][0-9]{8}/;
ok(!eg.test(JSON.stringify(radar || {})), 'TRACK-CLIENT-HIDDEN-FIELDS · رد الرادار مفيهوش رقم موبايل مصري');
ok(!eg.test(JSON.stringify(payload || {})), 'TRACK-CLIENT-HIDDEN-FIELDS · رد التتبع مفيهوش رقم موبايل مصري');
done('TRACK-CLIENT-HIDDEN-FIELDS');
