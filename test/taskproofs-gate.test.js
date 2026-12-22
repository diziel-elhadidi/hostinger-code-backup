'use strict';
// test/taskproofs-gate.test.js — ٢٢ ديسمبر ٢٠٢٦
// POST /api/taskproofs كان بـgetUser بس: أي سواق/عميل/متقدم يكتب دليل على أي مهمة.
// وسجل الأدلة هو اللي بنقيس بيه إقفال البنود — فلو أي حد يكتب فيه، مش دليل.
const H = require('./_evharness').boot('tpg');

(async () => {
  H.ins('tasks', { code: 'T-1', title: 'مهمة', assignee: 'drv-own', status: 'مفتوحة', dept: 'operations', kind: 'مهمة', verified_at: new Date().toISOString(), verified_by: 'qa', created_at: new Date().toISOString() });
  const body = { code: 'T-1', kind: 'note', screen_no: '1', button_no: '0', note: 'دليل' };
  const post = (uid) => H.call('POST', '/api/taskproofs', { cookie: H.sess(uid), body });
  const mk = (role, name, extra) => H.user(name, role, Object.assign({ email_verified: 1 }, extra || {}));

  const ops = mk('operations', 'qa-tp-ops');
  const adm = mk('admin', 'qa-tp-admin');
  const drvOwn = mk('driver', 'drv-own');
  const drvOther = mk('driver', 'drv-other');
  const portal = mk('portal', 'qa-tp-portal');
  const appl = mk('applicant', 'qa-tp-appl');

  H.ok('مسؤول التشغيل بيكتب دليل', (await post(ops)).status === 200, '');
  H.ok('الأدمن بيكتب دليل', (await post(adm)).status === 200, '');
  H.ok('السواق المسندة له المهمة بيكتب دليل', (await post(drvOwn)).status === 200, '');
  const r4 = await post(drvOther);
  H.ok('سواق تاني → ٤٠٣', r4.status === 403, 'status ' + r4.status + ' ' + String(r4.body).slice(0, 90));
  const r5 = await post(portal);
  H.ok('حساب بوابة → ٤٠٣', r5.status === 403, 'status ' + r5.status);
  const r6 = await post(appl);
  H.ok('متقدم → ٤٠٣', r6.status === 403, 'status ' + r6.status);
  H.ok('ورسالة الرفض بتقول مين يقدر', /مسؤول التشغيل|المسندة له/.test(String(r4.body)), String(r4.body).slice(0, 110));
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
