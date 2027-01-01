'use strict';
// ASSIGN-GATE-CHECK-500 (٣١ ديسمبر ٢٠٢٦): GET /api/assign-gate/check كان بيرجّع ٥٠٠ دايمًا
// (ReferenceError: _maskGateNid is not defined) لأن الدالة كانت معرّفة جوه بلوك /assign-gate/report.
// الفحص بينادي المسار الحقيقي على السيرفر ويقرا الرد.
const N = require('./_named')('ASSIGN-GATE-CHECK');
const H = require('./_evharness').boot('assigngate');
(async () => {
  const t = H.D.now();
  H.ins('drivers', { code: 'DR-AG1', name: 'سواق بوابة', phone: '01000000400', status: 'نشط', approval: 'معتمد', national_id: '29001011234529', license_exp: '2028-12-31', created_at: t });
  const uid = H.user('ag_ops', 'operations');
  const ck = H.sess(uid);
  N.ok(!!H.db.prepare("SELECT 1 FROM drivers WHERE code='DR-AG1'").get(), 'السواق مزروع فعلًا في الجدول', 'DR-AG1');
  const r = await H.call('GET', '/api/assign-gate/check?driver=DR-AG1', { cookie: ck });
  N.ok(r.status === 200, 'فحص بوابة الإسناد بيرد ٢٠٠ (كان ٥٠٠)', r.status + ' ' + String(r.body).slice(0, 200));
  const j = r.json || {};
  N.ok(String(j.driver) === 'DR-AG1', 'الرد بيوصف السواق المطلوب', JSON.stringify(j).slice(0, 160));
  N.ok('ok' in j && Array.isArray(j.missing), 'الرد فيه نتيجة البوابة والناقص', JSON.stringify(j).slice(0, 160));
  N.ok(!/ReferenceError|_maskGateNid/.test(String(r.body)), 'مفيش ReferenceError في الرد', String(r.body).slice(0, 120));
  const rep = await H.call('GET', '/api/assign-gate/report', { cookie: ck });
  N.ok(rep.status === 200, 'شاشة التقرير لسه شغالة ٢٠٠', rep.status);
  N.done();
})();
