'use strict';
// OFFICE-CANNOT-SET-LOADED — «تم التحميل» مابيتحركش من المكتب، من السواق في تطبيقه أو من مدير النظام بس.
// البند في الشيت مكتوب عليه «مش قابل للتيست» — وده غلط: الحارس موجود في server.js:1081
//   if (existing && ['تم التحميل','في الطريق'].includes(to) && r !== 'admin') throw forbid('بدء الرحلة وتحريكها للسائق من تطبيقه أو لمدير النظام فقط');
// التيست بينادي الـAPI الحقيقي (PUT /api/operations/:code) بدور operations وبعدين بدور admin،
// ويثبت إن الرفض جه من الحارس ده بالذات (نص الرسالة) مش من بوابة تانية.
const DIR = require('./_drill').mk('officeloaded-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('officeloaded');
const D = H.D;

// بوابات تانية على نفس المسار مش موضوع البند — بتتخطى عشان نوصل للحارس نفسه
require('../stages').clientPriceOk = () => ({ ok: true });
require('../paygate').guard = () => ({ ok: true, mode: 'off' });
// بوابة نسبة توثيق العربية (DOCSCORE-ENFORCE) — مش موضوع البند، وبتقفل أي تعديل على عربية بلا مستندات
require('../docscore').gateStrict = () => ({ ok: true });

const MSG = 'بدء الرحلة وتحريكها للسائق من تطبيقه أو لمدير النظام فقط';

H.ins('drivers', { code: 'DR-850', name: 'سواق ٨٥٠', status: 'نشط', approval: 'معتمد', is_test: 0 });
H.ins('trucks', { code: 'TR-850', head_plate: 'ط ب س ٨٥٠', status: 'متاحة', is_test: 0 });
H.ins('parties', { code: 'CD-850', name: 'عميل ٨٥٠', type: 'عميل مباشر', is_test: 0 });
H.ins('operations', {
  code: 'OP-850', status: 'جاري التنفيذ', driver: 'DR-850', truck: 'TR-850', client: 'CD-850',
  approval: 'معتمد', client_ok: 'موافق', owner_ok: 'موافق', driver_ok: 'موافق',
  start_date: '2026-12-31', c_rate: 1000, s_rate: 800, c_cur: 'EGP', s_cur: 'EGP', is_test: 0,
});
// صورة التحميل الإلزامية (بوابة تانية على نفس الانتقال — مش موضوع البند)
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at) VALUES('operations','OP-850','صور التحميل','load.jpg','image/jpeg',10,'x.jpg',?)").run(D.now());

const officeUid = H.user('office850', 'office', {});
const opsUid = H.user('ops850', 'operations', {});
const adminUid = H.user('admin850', 'admin', {});

(async () => {
  // (١) المكتب (office) — ممنوع
  const r1 = await H.call('PUT', '/api/operations/OP-850', { cookie: H.sess(officeUid), body: { status: 'تم التحميل' } });
  H.ok(r1.status === 403, 'OFFICE-CANNOT-SET-LOADED: دور office مابيحرّكش النقلة لـ«تم التحميل» (٤٠٣)', r1.status + ' ' + String(r1.body).slice(0, 200));
  H.ok(!String(r1.body).includes('"status":"تم التحميل"'), 'OFFICE-CANNOT-SET-LOADED: المكتب مامشاش الحالة فعلًا', String(r1.body).slice(0, 160));

  // (٢) التشغيل (operations) — ممنوع برضه
  const r2 = await H.call('PUT', '/api/operations/OP-850', { cookie: H.sess(opsUid), body: { status: 'تم التحميل' } });
  H.ok(r2.status === 403, 'OFFICE-CANNOT-SET-LOADED: دور operations مابيحرّكش النقلة لـ«تم التحميل» (٤٠٣)', r2.status + ' ' + String(r2.body).slice(0, 200));
  H.ok(String(r2.body).includes(MSG), 'OFFICE-CANNOT-SET-LOADED: الرفض جه من حارس «مدير النظام أو تطبيق السواق» بالنص', String(r2.body).slice(0, 200));

  // (٣) الحالة ماتغيّرتش بعد الرفضين
  const st = D.db.prepare("SELECT status FROM operations WHERE code='OP-850'").get().status;
  H.ok(st === 'جاري التنفيذ', 'OFFICE-CANNOT-SET-LOADED: النقلة فضلت «جاري التنفيذ» بعد الرفضين', st);

  // (٤) مدير النظام — مسموح (البوابات التانية متخطاة فوق، فالمتبقي هو الحارس)
  const r3 = await H.call('PUT', '/api/operations/OP-850', { cookie: H.sess(adminUid), body: { status: 'تم التحميل' } });
  H.ok(r3.status === 200, 'OFFICE-CANNOT-SET-LOADED: مدير النظام بيمشي النقلة لـ«تم التحميل» (٢٠٠)', r3.status + ' ' + String(r3.body).slice(0, 200));
  const st2 = D.db.prepare("SELECT status FROM operations WHERE code='OP-850'").get().status;
  H.ok(st2 === 'تم التحميل', 'OFFICE-CANNOT-SET-LOADED: الحالة اتغيرت فعلًا لـ«تم التحميل» بعد موافقة الأدمن', st2);

  H.done();
})();
