'use strict';
// test_APP_AREA_MISMATCH_04 — APP-AREA-MISMATCH-04: مابينة منطقة الحساب في /api/meta
// العيب المبلَّغ: حساب سائق بيدخل ٢٠٠ وبعدها GET /api/meta بيرجّع ٤٠٣ بـ"app":"staff".
// التيست بيمشي على الستة أدوار ويقيس: كل دور بياخد ٢٠٠ على منطقته، و٤٠٣ على منطقة غلط بالـapp الصح.
const H = require('./_evharness').boot('apparea');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
const meta = async (uid, area) => H.call('GET', '/api/meta', { cookie: H.sess(uid), headers: { 'x-app-area': area } });

(async () => {
  const DR = require('../driver'), AG = require('../agent'), PT = require('../portal'), OB = require('../onboard');

  // ١) عميل فرد (طرف عميل + client_class فرد)
  const p1 = 'CD-T1'; H.ins('parties', { code: p1, name: 'عميل فرد', type: 'عميل مباشر', client_class: 'فرد', phone: '01110000001', status: 'نشط', approval: 'معتمد' });
  const c1 = H.ins('users', { username: 'cl1', name: 'عميل فرد', role: PT.ROLE, party: p1, active: 1, salt: 's', hash: 'h', email: 'cl1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'client' }) });
  let r = await meta(c1, 'client'); ok(r.status === 200, '١) عميل فرد على تطبيق العميل', { s: r.status, j: r.json && r.json.app });
  r = await meta(c1, 'driver'); ok(r.status === 403 && r.json && r.json.app === 'client', '١) نفس العميل على تطبيق السواق مرفوض بـapp=client', { s: r.status, app: r.json && r.json.app });

  // ٢) عميل شركة
  const p2 = 'CD-T2'; H.ins('parties', { code: p2, name: 'شركة', type: 'عميل مباشر', client_class: 'شركة', phone: '01110000002', status: 'نشط', approval: 'معتمد' });
  const c2 = H.ins('users', { username: 'co1', name: 'شركة', role: PT.ROLE, party: p2, active: 1, salt: 's', hash: 'h', email: 'co1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'client' }) });
  r = await meta(c2, 'client'); ok(r.status === 200, '٢) عميل شركة على تطبيق العميل', { s: r.status, app: r.json && r.json.app });

  // ٣) سائق
  const c3 = H.ins('users', { username: 'dr1', name: 'سواق', role: DR.ROLE, active: 1, salt: 's', hash: 'h', email: 'dr1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'driver' }) });
  r = await meta(c3, 'driver'); ok(r.status === 200 && r.json && r.json.app === 'driver', '٣) السواق على تطبيق السواق', { s: r.status, app: r.json && r.json.app });

  // ٤) مالك (طرف «مالك فرد»)
  const p4 = 'OW-T1'; H.ins('parties', { code: p4, name: 'مالك', type: 'مالك فرد', phone: '01110000004', status: 'نشط', approval: 'معتمد' });
  const c4 = H.ins('users', { username: 'ow1', name: 'مالك', role: PT.ROLE, party: p4, active: 1, salt: 's', hash: 'h', email: 'ow1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'supplier' }) });
  r = await meta(c4, 'owner'); ok(r.status === 200, '٤) المالك على تطبيق الشريك/المالك', { s: r.status, app: r.json && r.json.app });

  // ٥) وكيل
  const c5 = H.ins('users', { username: 'ag1', name: 'وكيل', role: AG.ROLE, active: 1, salt: 's', hash: 'h', email: 'ag1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'agent' }) });
  r = await meta(c5, 'agent'); ok(r.status === 200 && r.json && r.json.app === 'agent', '٥) الوكيل على تطبيق الوكيل', { s: r.status, app: r.json && r.json.app });

  // ٦) موظف
  const c6 = H.ins('users', { username: 'st1', name: 'موظف', role: 'operations', active: 1, salt: 's', hash: 'h', email: 'st1@ex.com', email_verified: 1 });
  r = await meta(c6, 'staff'); ok(r.status === 200, '٦) الموظف على تطبيق الموظفين', { s: r.status, app: r.json && r.json.app });

  // ٧) حساب متقدّم (applicant) بنوع سائق: لسه بانتظار الاعتماد
  const c7 = H.ins('users', { username: 'ap1', name: 'متقدم سائق', role: OB.ROLE, active: 1, salt: 's', hash: 'h', email: 'ap1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'driver' }) });
  r = await meta(c7, 'driver'); ok(r.status === 200 && r.json && r.json.app === 'driver', '٧) متقدّم بنوع سائق على تطبيق السواق', { s: r.status, app: r.json && r.json.app });

  // ٨) حساب بدور غير معروف (زي ما بيتعمل من شاشة المستخدمين من غير دور) مايتحسبش staff بالغلط
  const c8 = H.ins('users', { username: 'gh1', name: 'بلا دور', role: '', active: 1, salt: 's', hash: 'h', email: 'gh1@ex.com', email_verified: 1, perms: JSON.stringify({ kind: 'driver' }) });
  r = await meta(c8, 'driver');
  ok(r.status === 200, '٨) حساب دوره فاضي ونوعه سائق بيدخل تطبيق السواق (مش staff)', { s: r.status, app: r.json && r.json.app });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
