'use strict';
// test_UJ_VENDOR_02_REFERRAL — UJ-VENDOR-02 «إحالة من مالك أو سائق»
// الفكرة: مالك عربية أو سائق يقدر يحيل مزود خدمة، والإحالة تتربط بصاحب الكود.
// القياس: كود إحالة مالك وكود إحالة سائق على مسار تسجيل مزود الخدمة ⇒ الحساب الجديد بياخد
//   ref_code + referrer_user، وسجل الإحالة (referral_log) بيسجل attach باسم صاحب الكود.
const H = require('./_evharness').boot('vendor02');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  const PT = require('../portal'), DR = require('../driver');

  // مالك عربية (طرف «مالك فرد» + حساب بوابة)
  H.ins('parties', { code: 'OW-902', name: 'مالك محيل', type: 'مالك فرد', phone: '01110000902', status: 'نشط', approval: 'معتمد' });
  const ownerId = H.ins('users', { username: 'ow902', name: 'مالك محيل', role: PT.ROLE, party: 'OW-902', active: 1, salt: 's', hash: 'h', email: 'ow902@ex.com', email_verified: 1, my_code: 'OWREF2', perms: JSON.stringify({ kind: 'supplier' }) });

  // ١) إحالة من مالك ⇒ مزود خدمة
  const r1 = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مزود محال من مالك', phone: '01066600101', email: 'v02-1@ex.com', password: 'pass123456', supplier_class: 'خدمة', provider_specialty: 'زيوت', contact: 'القاهرة', address: 'المنطقة', ref_code: 'OWREF2', accept_terms: true } });
  ok(r1.status === 200, '١) تسجيل مزود خدمة بكود مالك بينجح', { s: r1.status, j: r1.json });
  const u1 = H.db.prepare('SELECT id,ref_code,referrer_user FROM users WHERE phone=?').get('01066600101');
  ok(u1 && u1.ref_code === 'OWREF2', '١) كود الإحالة محفوظ على الحساب الجديد', u1);
  ok(u1 && Number(u1.referrer_user) === ownerId, '١) الإحالة مربوطة بالمالك صاحب الكود', { referrer_user: u1 && u1.referrer_user, ownerId });
  const log1 = H.db.prepare("SELECT * FROM referral_log WHERE action='attach' AND code='OWREF2'").get();
  ok(!!log1 && Number(log1.user_id) === Number(u1.id), '١) سجل الإحالة فيه صف attach للكود', log1);

  // ٢) إحالة من سائق ⇒ مزود خدمة
  const drvId = H.ins('users', { username: 'drv902', name: 'سواق محيل', role: DR.ROLE, active: 1, salt: 's', hash: 'h', email: 'drv902@ex.com', email_verified: 1, my_code: 'DRREF2', perms: JSON.stringify({ kind: 'driver' }) });
  const r2 = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مزود محال من سائق', phone: '01066600102', email: 'v02-2@ex.com', password: 'pass123456', supplier_class: 'خدمة', provider_specialty: 'كاوتش', contact: 'الجيزة', address: 'المنطقة', ref_code: 'DRREF2', accept_terms: true } });
  ok(r2.status === 200, '٢) تسجيل مزود خدمة بكود سائق بينجح', { s: r2.status });
  const u2 = H.db.prepare('SELECT id,ref_code,referrer_user FROM users WHERE phone=?').get('01066600102');
  ok(u2 && u2.ref_code === 'DRREF2' && Number(u2.referrer_user) === drvId, '٢) إحالة السائق مربوطة بالسائق', { u2, drvId });

  // ٣) كود مش موجود: مايتسجلش على الحساب
  const r3 = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مزود بكود غلط', phone: '01066600103', email: 'v02-3@ex.com', password: 'pass123456', supplier_class: 'خدمة', provider_specialty: 'سولار', contact: 'طنطا', address: 'المنطقة', ref_code: 'NOPE99', accept_terms: true, ref_soft: true } });
  ok(r3.status === 200, '٣) كود غلط مع ref_soft مايوقفش التسجيل', { s: r3.status });
  const u3 = H.db.prepare('SELECT id,ref_code,referrer_user FROM users WHERE phone=?').get('01066600103');
  ok(u3 && !u3.referrer_user, '٣) كود غلط مايربطش الحساب بحد', u3);

  // ٤) كود المالك: نوعه «owner» وبادئته OWN (كان بيتحسب عميل فياخد CLI)
  const RF = require('../referral');
  const owRow = H.db.prepare('SELECT * FROM users WHERE id=?').get(ownerId);
  ok(RF.kindOf(owRow) === 'owner', '٤) نوع حساب المالك بقى owner', { kind: RF.kindOf(owRow) });
  H.db.prepare('UPDATE users SET my_code=NULL WHERE id=?').run(ownerId);   // عشان نشوف البادئة اللي بتتولد، مش كود محفوظ مسبقًا
  const owCode = RF.myCode(ownerId);
  ok(/^OWN/.test(String(owCode)), '٤) كود المالك بيبدأ بـOWN (كان CLI)', { code: owCode });
  // والسائق والعميل زي ما هم
  const drvRow = H.db.prepare('SELECT * FROM users WHERE id=?').get(drvId);
  H.db.prepare('UPDATE users SET my_code=NULL WHERE id=?').run(drvId);
  ok(RF.kindOf(drvRow) === 'driver' && /^DRV/.test(String(RF.myCode(drvId))), '٤) كود السائق لسه DRV', { code: RF.myCode(drvId) });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
