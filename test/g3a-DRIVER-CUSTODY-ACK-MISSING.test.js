'use strict';
// DRIVER-CUSTODY-ACK-MISSING — driver.js بيقرا custody_client_ack ومفيش شاشة بتكتبه،
// والإقرار الحقيقي في custody_acks. النتيجة: شرط السواق بيفضل مكسور على نقلة العميل أقر عليها.
const N = require('./_named')('DRIVER-CUSTODY-ACK-MISSING');
const H = require('./_evharness').boot('g3a-drvcust');
(async () => {
  const CF = require('../custodyflow');
  const CA = require('../custodyack');
  H.ins('parties', { code: 'CD-DM', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-DM', date: '2026-12-01', client: 'CD-DM', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-DM', offer: 'OF-DM', status: 'في الطريق', start_date: '2026-12-02', has_custody: 'نعم', approval: 'معتمد', created_at: H.D.now() });
  H.ins('drivers', { code: 'DR-DM', name: 'سواق', phone: '01099998888', status: 'نشط' });
  H.D.bump && H.D.bump();
  require('../custodyack').ensure();
  H.D.db.prepare("INSERT INTO custody(date,operation,side,amount,notes,created_at) VALUES(?,?,?,?,?,?)").run('2026-12-02','OP-DM','العميل فقط',0,'سجل عهدة للفحص',H.D.now());
  const ck = H.sess(H.user('dm_client', 'portal', { party: 'CD-DM', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/ops/OP-DM/custody-ack', { cookie: ck, body: { signer_name: 'محمد العميل' } });
  N.ok(r.status === 200, 'العميل أقر من شاشته', r.status + ' ' + r.body.slice(0, 160));
  const ackRow = H.D.db.prepare("SELECT * FROM custody_acks WHERE operation='OP-DM' AND party='client' AND void=0").get();
  N.ok(!!ackRow, 'الإقرار متخزن في custody_acks (المصدر اللي CF.gate بيقراه)', !!ackRow);
  const opRow = H.D.db.prepare("SELECT * FROM operations WHERE code='OP-DM'").get();
  const gate = CF.gate('OP-DM');
  const driverSeesClientAck = !!(opRow && opRow.custody_client_ack);
  N.ok(driverSeesClientAck, 'شرط السواق (custodyack.bothOk) شايف إقرار العميل — نفس المتغير اللي driver.js:232 بيقراه', { custody_client_ack: opRow && opRow.custody_client_ack, cf_gate_ok: gate.ok });
  N.done();
})();
