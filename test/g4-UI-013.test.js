'use strict';
// test/g4-UI-013.test.js — UI-013: تطبيق العميل بيعمل POST portal/shipments/:code/share و share-stop.
//   المطلوب: العميل يبدأ مشاركة، ويوقفها، واللينك/الجلسة تقف فعلاً.
const path = require('node:path');
const { ROOT, ok, done, src, tempDb } = require('./_g4');
const { D } = tempDb('ui013');
const SH = require(path.join(ROOT, 'share'));
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };

D.db.prepare('INSERT INTO parties(code,name,type,status) VALUES(?,?,?,?)').run('CL-1', 'شركة العميل', 'عميل', 'نشط');
D.db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-1', 'CL-1', 'تم الاتفاق');
D.db.prepare('INSERT INTO operations(code,offer,truck,status) VALUES(?,?,?,?)').run('OP-1', 'OF-1', 'T-1', 'في الطريق');
const u = { id: 7, role: 'portal', party: 'CL-1', username: 'client7' };

const s1 = SH.startSession(u, { op: 'OP-1', lat: 30.1, lng: 31.2, acc: 20 }, '1.1.1.1', bad, forbid, nf);
ok(s1 && s1.ok === true, 'UI-013 · العميل بيبدأ مشاركة', s1 && s1.status);
ok(s1 && (s1.status === 'active' || s1.status === 'شغالة') && s1.op === 'OP-1', 'UI-013 · الجلسة شغالة على نقلته', s1 && (s1.status + '/' + s1.status_ar));
ok(s1 && s1.audience === 'ops+parties', 'UI-013 · الجمهور من قاعدة السيرفر (أوبريشن + أطراف النقلة)', s1 && s1.audience);
ok(s1 && s1.can && s1.can.stop === true, 'UI-013 · الزرار بيقدر يوقف');
ok(!!SH.activeOf(7), 'UI-013 · فيه جلسة نشطة للحساب');

const s2 = SH.stopSession(u, { reason: 'خلصت' }, '1.1.1.1', bad, forbid, nf);
ok(s2 && (s2.status === 'stopped' || s2.status === 'متوقفة') && /متوقفة/.test(String(s2.status_ar || '')), 'UI-013 · الإيقاف بيقفل الجلسة', s2 && (s2.status + '/' + s2.status_ar));
ok(s2 && s2.stopped_at, 'UI-013 · وقت الإيقاف متسجل');
ok(SH.activeOf(7) === null, 'UI-013 · بعد الإيقاف مفيش جلسة نشطة (الموقع وقف)');

const P = src('portal.js');
ok(/p\[3\] === 'share' \|\| p\[3\] === 'share-stop'/.test(P), 'UI-013 · مسار share و share-stop موجودين في البوابة');
ok(/SH\.startSession\(u,/.test(P) && /SH\.stopSession\(u,/.test(P), 'UI-013 · البوابة بتستخدم نفس share.startSession/stopSession');
ok(/المشاركة الحية لحسابات التشغيل والتطبيقات/.test(src('share.js')), 'UI-013 · راوت /api/share/start لسه بيرفض البوابة');
done('UI-013');
