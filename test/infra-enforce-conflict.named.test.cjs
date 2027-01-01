'use strict';
// INFRA-ENFORCE-CONFLICT: اعتماد الشاحنة لازم يقبل الرخصة المرفوعة بالاسم المطبَّع («رخصة عربية»)، مش يطالب بـ«ترخيص».
const N = require('./_named')('INFRA-ENFORCE-CONFLICT');
const H = require('./_evharness').boot('infra-named');
(async () => {
  const owner = N.codeOf(H.D.insert('parties', { name: 'مالك', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'boss2'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'IN-1', type: 'تريلا', owner1: owner, owner_name: 'مالك', tons: 30, status: 'متاحة', approval: 'بانتظار الموافقة', head_exp: '2027-12-31', insurance_exp: '2027-12-31', is_test: 0 }, 'boss2'));
  H.D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('trucks',?,?,?,?,?,?,?,?)")
    .run(truck, 'رخصة عربية', 'l.jpg', 'image/jpeg', 10, 'x.jpg', H.D.now(), 'test');
  const ck = H.sess(H.user('boss', 'admin'));
  const r = await H.call('POST', '/api/approvals/trucks/' + encodeURIComponent(truck) + '/approve', { cookie: ck, body: {} });
  N.ok(r.status === 200, 'الاعتماد بيعدّي والرخصة مرفوعة', r.status + ' ' + r.body.slice(0, 160));
  N.done();
})();
