'use strict';
// ============================================================================
// test/barrier-UJ-ORG-16.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: «صلاحية «يطلب شحنة» تُمنح لأعضاء فريق الوكيل والمالك — مش مقصورة على نوع حساب العميل».
//   الفحص سلوكي: المصفوفة الحقيقية (partyroles.MATRIX) + حساب portal عضو على طرف مالك/وكيل
//   بيدّي request من orgteam.permsForAccount، والماليات لسه مقفولة عليه.
//   node test/barrier-UJ-ORG-16.test.js
// ============================================================================
const B = require('./_barrier').boot('uj-org-16');
const T = require('./_barrier').harness('UJ-ORG-16');
const OT = require('../orgteam');
const PR = require('../partyroles');

T.ok(PR.MATRIX.owner.request === true, 'مصفوفة المالك: «يطلب شحنة» = نعم', PR.MATRIX.owner.request);
T.ok(PR.MATRIX.agent.request === true, 'مصفوفة الوكيل: «يطلب شحنة» = نعم', PR.MATRIX.agent.request);
T.ok(PR.MATRIX.client.request === true, 'مصفوفة العميل: «يطلب شحنة» = نعم', PR.MATRIX.client.request);
T.ok(PR.MATRIX.owner.approve_shipment === true && PR.MATRIX.client.approve_shipment === false,
  'الموافقة على الشحنة للمالك مش للعميل', [PR.MATRIX.owner.approve_shipment, PR.MATRIX.client.approve_shipment]);

B.ins('parties', { code: 'PT-OWN', name: 'مالك تجربة', type: 'مالك فرد', status: 'نشط' });
B.ins('parties', { code: 'PT-AG', name: 'وكيل تجربة', type: 'وكيل', status: 'نشط' });

const ownerAcct = { id: 1, username: 'own1', role: 'owner', party: 'PT-OWN', p: { code: 'PT-OWN', type: 'مالك فرد' }, perms: {} };
const agentAcct = { id: 2, username: 'ag1', role: 'agent', party: 'PT-AG', p: { code: 'PT-AG', type: 'وكيل' }, perms: {} };
const member = { id: 3, username: 'own1-m', role: 'portal', party: 'PT-OWN', p: { member: true } };

T.ok(OT.permsForAccount(ownerAcct, ownerAcct.p).request === true, 'حساب مالك: «يطلب شحنة» متاح');
T.ok(OT.permsForAccount(agentAcct, agentAcct.p).request === true, 'حساب وكيل: «يطلب شحنة» متاح');
const mp = OT.permsForAccount(member, { kind: 'owner', p: { code: 'PT-OWN', type: 'مالك فرد' } });
T.ok(mp.request === true, 'عضو فريق المالك (member) بياخد «يطلب شحنة»', mp);
T.ok(OT.gate(member, 'request') === null, 'وبيعدّي من بوابة orgteam على «يطلب شحنة»', OT.gate(member, 'request'));
T.ok(OT.can(member, 'request') === true, 'orgteam.can(member, request) = نعم');
T.ok(OT.ROLE_KEYS.member.includes('request'), 'دور «عضو فريق» بياخد request في orgteam', OT.ROLE_KEYS.member);

const PK = require('../portal').PERM_KINDS;
T.ok(Array.isArray(PK.request) && ['client', 'supplier', 'owner'].every((k) => PK.request.includes(k)),
  'بوابة الطلب بتسمح client + supplier + owner', PK.request);
T.ok(!PK.approve_shipment.includes('client'), '«يوافق على الشحنة» مش مفتوحة للعميل', PK.approve_shipment);
T.done();
