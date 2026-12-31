'use strict';
// test/POD-RETENTION-24M.named.test.cjs — صور إثبات التسليم بتتحذف بعد ٢٤ شهر
//   todo-01M9HE19R: البنية موجودة (retention_runs) بس مفيش سياسة ولا جوب لصور POD.
const H = require('./_evharness').boot('podret');
const D = require('../db');
const PR = require('../podretention');
const K = require('../compute');

const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();
const pod = (op, daysAgo) => D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,'image/jpeg',10,?,?,?,?)")
  .run(op, K.POD_KIND, 'pod-' + op + '-' + daysAgo + '.jpg', 'st-' + Math.random(), 'اختبار', iso(daysAgo), 'qa');

H.ins('operations', { code: 'OP-CLOSED', status: 'تم التسليم', start_date: '2023-01-01' });
H.ins('operations', { code: 'OP-OPEN', status: 'جاري التنفيذ', start_date: '2023-01-01' });

pod('OP-CLOSED', 800);    // أقدم من ٢٤ شهر ونقلة مقفولة ⇒ يتمسح
pod('OP-CLOSED', 100);    // جديد ⇒ يفضل
pod('OP-OPEN', 800);      // قديم بس نقلة مفتوحة ⇒ يفضل

const out = PR.run(D.db);
H.ok('POD-RETENTION · حذف الصورة الأقدم من ٢٤ شهر على نقلة مقفولة', out.deleted === 1, out);
H.ok('POD-RETENTION · الجديدة فضلت', out.kept >= 1, out.kept);
const left = D.db.prepare("SELECT ref_code, created_at FROM attachments WHERE kind=?").all(K.POD_KIND);
H.ok('POD-RETENTION · صورة النقلة المفتوحة فضلت', left.some((r) => r.ref_code === 'OP-OPEN'), left.map((r) => r.ref_code));
H.ok('POD-RETENTION · الصورة القديمة اتشالت من الجدول', !left.some((r) => r.ref_code === 'OP-CLOSED' && String(r.created_at).startsWith('20') && Date.parse(r.created_at) < Date.now() - 700 * 86400000), left.length);

const run = D.db.prepare("SELECT * FROM retention_runs WHERE kind='pod' ORDER BY id DESC LIMIT 1").get();
H.ok('POD-RETENTION · التشغيل اتسجل في retention_runs', !!run && Number(run.deleted) === 1, run && { d: run.deleted, k: run.kept });
H.ok('POD-RETENTION · المدة ٢٤ شهر (٧٣٠ يوم)', PR.DAYS === 730, PR.DAYS);
H.ok('POD-RETENTION · مدة الاحتفاظ متسجلة مع التشغيل', /retention_days=730/.test(String(run && run.note)), run && run.note);

H.done();
