'use strict';
// test/ui-018-agent-drivers-sql.test.js — UI-018 (بوابة الوكيل · قسم السائقين)
// العيب: استعلام agent/drivers فيه نص JS جوه الـSQL ⇒ خطأ صيغة دايماً، والقسم كله واقف.
// القياس المطلوب: GET agent/drivers ⇒ 200 بقايمة سائقين مش خطأ SQL.
// التشغيل: node test/ui-018-agent-drivers-sql.test.js
const H = require('./_evharness').boot('ui018');

(async () => {
  const agId = H.user('qa-agent-1', 'agent', { party: 'AG-1' });
  H.ins('agents', { code: 'AG-1', name: 'وكيل اختبار', phone: '01000000999', status: 'نشط' });
  H.ins('drivers', { code: 'DR-1', name: 'سواق اختبار', phone: '01000000998', agent: 'AG-1', status: 'نشط' });
  const ck = H.sess(agId);

  const r = await H.call('GET', '/api/agent/drivers', { cookie: ck });
  const body = String(r.body || '');
  H.ok('GET agent/drivers بيرد 200', r.status === 200, r.status + ' ' + body.slice(0, 220));
  H.ok('الرد قايمة سائقين مش خطأ SQL', !/SQL|syntax|near |no such column/i.test(body), body.slice(0, 220));
  H.ok('السواق اللي على الوكيل ظاهر', /DR-1|سواق اختبار/.test(body), body.slice(0, 220));

  H.done();
})();
