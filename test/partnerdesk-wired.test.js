'use strict';
// ============================================================================
// test/partnerdesk-wired.test.js — PARTNERDESK-DEAD-ROUTE
//   `partnerdesk.js` (مساحة إدارة المالك والوكيل) كان مكتوب ومختبر من التيست مباشرة
//   (PD.route(...)) ومش موصول بالسيرفر — فـGET /api/portal/manage و/api/agent/manage
//   كانوا **٤٠٤ في التشغيل** رغم إن التيست الوحدي أخضر. الفحص ده بيقيس من **السيرفر** نفسه.
//   node test/partnerdesk-wired.test.js
// ============================================================================
const N = require('./_named')('PARTNERDESK-WIRED');
const H = require('./_evharness').boot('partnerdesk-wired');
const D = H.D;
const PT = require('../portal');

N.ok(!!PT.ROLE, '٠) دور حساب المالك في البوابة معروف', PT.ROLE);

H.ins('parties', { code: 'PD-C1', name: 'مالك', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
H.ins('parties', { code: 'PD-AG1', name: 'وكيل', type: 'مورد', status: 'نشط', approval: 'معتمد' });
H.ins('agents', { code: 'PD-AG1', name: 'وكيل', own_party: 'PD-AG1', status: 'نشط', phone: '01000000001' });
try { D.bump(); } catch (e) { /* لا */ }

const owner = H.sess(H.user('pd_owner', PT.ROLE, { party: 'PD-C1', perms: JSON.stringify({ owner: true, accounts: true }) }));
const staff = H.sess(H.user('pd_staff', 'operations', {}));
const agent = H.sess(H.user('pd_agent', 'agent', { party: 'PD-AG1', perms: JSON.stringify({ owner: true }) }));

(async () => {
  const r1 = await H.call('GET', '/api/portal/manage', { cookie: owner });
  N.ok(r1.status === 200, '١) GET /api/portal/manage بيوصل للسيرفر (كان ٤٠٤)', { s: r1.status, body: String(r1.body || '').slice(0, 140) });
  const r2 = await H.call('GET', '/api/portal/manage', { cookie: staff });
  N.ok(r2.status === 403, '٢) موظف على شاشة إدارة المالك = ٤٠٣', r2.status);
  const r3 = await H.call('GET', '/api/agent/manage', { cookie: agent });
  N.ok(r3.status === 200, '٣) GET /api/agent/manage بيوصل للسيرفر (كان ٤٠٤)', { s: r3.status, body: String(r3.body || '').slice(0, 140) });
  const r4 = await H.call('GET', '/api/agent/manage', { cookie: owner });
  N.ok(r4.status === 403, '٤) مالك على شاشة إدارة الوكيل = ٤٠٣', r4.status);
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.stack) || e)); N.done(); });
