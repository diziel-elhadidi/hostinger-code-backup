'use strict';
// test/g4-RATING-FINAL-NO-EDIT.test.js — التقييم نهائي وما يتعدلش، والاعتراض يبقى شكوى منفصلة.
//   الفحص بينادي twoway.submit الحقيقية على قاعدة مؤقتة: تقييم مرة، وبعدها محاولة تعديل.
const path = require('node:path');
const { ROOT, ok, done, tempDb } = require('./_g4');
const { D } = tempDb('ratingfinal');
const TW = require(path.join(ROOT, 'twoway'));
const today = new Date().toISOString().slice(0, 10);
D.db.prepare('INSERT INTO parties(code,name,type,status) VALUES(?,?,?,?)').run('CL-1', 'شركة العميل', 'عميل', 'نشط');
D.db.prepare('INSERT INTO drivers(code,name) VALUES(?,?)').run('DRV-1', 'سواق أول');
D.db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-1', 'CL-1', 'تم الاتفاق');
D.db.prepare('INSERT INTO operations(code,offer,truck,status,driver,delivery_date) VALUES(?,?,?,?,?,?)').run('OP-1', 'OF-1', 'T-1', 'تم التسليم', 'DRV-1', today);
const u = { id: 11, role: 'portal', party: 'CL-1', username: 'client1' };
let first = null, err1 = null;
try { first = TW.submit(u, { code: 'OP-1', stars: 5, note: 'تمام' }, { headers: { 'user-agent': 'test' }, socket: {} }); } catch (e) { err1 = e; }
ok(!err1 && first && first.ok === true, 'RATING-FINAL-NO-EDIT · التقييم الأول بيتسجل', err1 && err1.message);
let err2 = null;
try { TW.submit(u, { code: 'OP-1', stars: 1, note: 'غيرت رأيي' }, { headers: { 'user-agent': 'test' }, socket: {} }); } catch (e) { err2 = e; }
ok(!!err2 && err2.status === 409 && err2.code === 'RATING_FINAL', 'RATING-FINAL-NO-EDIT · محاولة التعديل مرفوضة 409 RATING_FINAL', err2 && { status: err2.status, code: err2.code });
ok(!!err2 && /شكوى/.test(String(err2.message)), 'RATING-FINAL-NO-EDIT · الرفض بيقول الاعتراض طريقه شكوى منفصلة', err2 && err2.message);
const st = TW.state(u, 'OP-1');
ok(st && st.can_edit === false, 'RATING-FINAL-NO-EDIT · can_edit=false بعد الإرسال', st && st.can_edit);
ok(st && st.mine && st.mine.stars === 5, 'RATING-FINAL-NO-EDIT · التقييم المسجل فضل ٥ نجوم (ماتغيرش)', st && st.mine);
const rows = D.db.prepare('SELECT stars FROM trip_ratings WHERE operation=?').all('OP-1');
ok(rows.length === 1 && rows[0].stars === 5, 'RATING-FINAL-NO-EDIT · صف واحد بس في القاعدة', rows);
done('RATING-FINAL-NO-EDIT');
