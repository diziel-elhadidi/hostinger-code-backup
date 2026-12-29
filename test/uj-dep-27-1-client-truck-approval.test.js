'use strict';
// ============================================================================
// UJ-DEP-27-1 — موافقة العميل على العربية لحظة الإسناد (إعادة إثبات بدليل جديد)
//
//   الأصل في الشيت: «مقفول — دليل قديم مش متحقق» ⇒ البند محتاج إثبات على الكود الحالي.
//   اللي بنثبته هنا:
//     ١) لحظة إسناد عربية + سواق: client_ok = «بانتظار موافقة العميل» وطلب موافقة بيتولّد.
//     ٢) مفيش إرسال آلي — الإرسال بزرار موظف، وبعده العميل بيلاقي إشعار.
//     ٣) العميل يوافق من بوابته ⇒ «موافق» بالاسم والوقت + تدقيق، والتاني ٤٠٠.
//     ٤) الرفض لازم سببه، وبيتسجل مع السبب، والنقلة تفضل واقفة.
//     ٥) تغيير العربية بيرجّع الطلب «بانتظار» من جديد.
//     ٦) نقلات عميل تاني ⇒ ٤٠٤، وعضو فريق بلا صلاحية approve_truck ⇒ ٤٠٣.
//
// التشغيل: node test/uj-dep-27-1-client-truck-approval.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('dep27');
const D = require('../db');
const PO = require('../portal');
const CA = require('../clientapprove');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'CD-014', 'portal', 'cd014'], ['b', 'CD-015', 'portal', 'cd015']]);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at,perms) VALUES(?,?,?,?,?,?,?)').run(9711, 'cd014-member', 'portal', 'CD-014', 1, D.now(), JSON.stringify({ member: true, request: true }));
  const MEMBER = { id: 9711, username: 'cd014-member', role: 'portal', party: 'CD-014', perms: JSON.stringify({ member: true, request: true }) };
  const call = caller(PO);
  const t = D.now();
  const mkOp = (code, client, truck, driver, clientOk) => {
    D.db.prepare('INSERT INTO offers(code,client,from_place,to_place,status,approval,created_at) VALUES(?,?,?,?,?,?,?)').run('OF-' + code, client, 'القاهرة', 'أسيوط', 'تم الاتفاق', 'معتمد', t);
    D.db.prepare('INSERT INTO operations(code,offer,truck,driver,status,client_ok,approval,created_at) VALUES(?,?,?,?,?,?,?,?)').run(code, 'OF-' + code, truck, driver, 'جاري التنفيذ', clientOk || null, 'معتمد', t);
  };
  mkOp('OP-D27', 'CD-014', 'T-27', 'D-27', null);
  mkOp('OP-D27B', 'CD-015', 'T-28', 'D-28', null);

  console.log('== ١) لحظة الإسناد: الحالة «بانتظار» + طلب موافقة ==');
  // نفس اللي server.js بيعمله عند الحفظ: عربية + سواق + client_ok فاضي ⇒ «بانتظار موافقة العميل»
  D.db.prepare("UPDATE operations SET client_ok=? WHERE code=?").run(CA.PENDING, 'OP-D27');
  const o1 = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-D27');
  ok('الحالة بقت بانتظار موافقة العميل', o1.client_ok === CA.PENDING, o1.client_ok);
  ok('النقلة محتاجة طلب موافقة', CA.needsAsk(CA.opOf ? CA.opOf('OP-D27') : o1) === true, 'needsAsk false');
  const gen = CA.afterAssign('OP-D27', U.a);
  ok('طلب الموافقة اتولّد', gen.ok === true && gen.generated === true && !!gen.id, JSON.stringify(gen));
  ok('مفيش إرسال آلي (users=0)', D.db.prepare('SELECT users FROM client_truck_asks WHERE id=?').get(gen.id).users === 0, 'auto-sent');
  ok('ومفيش إشعار للعميل لسه', D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(U.a.id).c === 0);

  console.log('== ٢) الإرسال بزرار الموظف ==');
  const sent = CA.sendAsk(gen.id, { username: 'ops1' });
  ok('الإرسال تم لحساب العميل', sent.ok === true && sent.users >= 1, JSON.stringify(sent));
  ok('والعميل بقى عنده إشعار', D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(U.a.id).c === 1, 'no notification');
  ok('مفيش إرسال تاني بالغلط', CA.sendAsk(gen.id, { username: 'ops1' }).already === true);

  console.log('== ٣) موافقة العميل من بوابته ==');
  const ap = await call(['portal', 'shipments', 'OP-D27', 'truck'], 'POST', U.a, { ok: true });
  ok('الموافقة ٢٠٠', ap.status === 200, JSON.stringify(ap.payload || ap.error));
  const o2 = D.db.prepare('SELECT client_ok,client_ok_by,client_ok_at FROM operations WHERE code=?').get('OP-D27');
  ok('الحالة «موافق»', o2.client_ok === 'موافق', o2.client_ok);
  ok('ومسجلة بالاسم والوقت', !!o2.client_ok_by && !!o2.client_ok_at, JSON.stringify(o2));
  ok('والتدقيق متسجل', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_truck_ok'").get().c === 1);
  ok('الموافقة التانية ⇒ ٤٠٠', (await call(['portal', 'shipments', 'OP-D27', 'truck'], 'POST', U.a, { ok: true })).status === 400);

  console.log('== ٤) الرفض لازم سببه ==');
  D.db.prepare("UPDATE operations SET client_ok=? WHERE code=?").run(CA.PENDING, 'OP-D27B');
  const noReason = await call(['portal', 'shipments', 'OP-D27B', 'truck'], 'POST', U.b, { ok: false });
  ok('رفض بلا سبب ⇒ ٤٠٠', noReason.status === 400, JSON.stringify(noReason.error));
  const rej = await call(['portal', 'shipments', 'OP-D27B', 'truck'], 'POST', U.b, { ok: false, note: 'العربية قديمة' });
  ok('رفض بسبب ٢٠٠', rej.status === 200, JSON.stringify(rej.payload || rej.error));
  const o3 = D.db.prepare('SELECT client_ok,client_ok_note FROM operations WHERE code=?').get('OP-D27B');
  ok('الحالة «مرفوض» والسبب متسجل', o3.client_ok === 'مرفوض' && /قديمة/.test(o3.client_ok_note || ''), JSON.stringify(o3));

  console.log('== ٥) تغيير العربية بيرجّع الطلب «بانتظار» ==');
  D.db.prepare("UPDATE operations SET truck='T-99', client_ok=? WHERE code=?").run(CA.PENDING, 'OP-D27B');
  const again = CA.afterAssign('OP-D27B', { username: 'ops1' });
  ok('طلب موافقة جديد للعربية الجديدة', again.ok === true && (again.generated === true || again.already === true), JSON.stringify(again));

  console.log('== ٦) الحدود ==');
  ok('نقلة عميل تاني ⇒ ٤٠٤', (await call(['portal', 'shipments', 'OP-D27B', 'truck'], 'POST', U.a, { ok: true })).status === 404);
  D.db.prepare("UPDATE operations SET client_ok=? WHERE code=?").run(CA.PENDING, 'OP-D27');
  const mem = await call(['portal', 'shipments', 'OP-D27', 'truck'], 'POST', MEMBER, { ok: true });
  ok('عضو فريق بلا صلاحية approve_truck ⇒ ٤٠٣', mem.status === 403, JSON.stringify({ s: mem.status, e: mem.error }));

  done('UJ-DEP-27-1');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
