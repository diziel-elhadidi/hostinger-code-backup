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
  N.ok(driverSeesClientAck, 'شرط السواق (custodyack.bothOk) شايف إقرار العميل — نفس المتغير اللي driver.js بيقراه', { custody_client_ack: opRow && opRow.custody_client_ack });
  N.ok(gate.ok === false, 'بعد إقرار العميل بس: التحرك لسه مقفول (ناقص السواق)', gate.blocked);
  try { CF.recordDriverAck('OP-DM', { name: 'سواق', by_user: 'test' }); } catch (e) { console.log('DRV_ACK_ERR', e.message); }
  const row2 = H.D.db.prepare("SELECT * FROM operations WHERE code='OP-DM'").get();
  N.ok(!!(row2 && row2.custody_driver_ack), 'إقرار السواق بيتكتب كمان على النقلة', row2 && row2.custody_driver_ack);
  N.ok(require('../custodyack').bothOk(row2) === true, 'الإقرارين مكتملين: bothOk=true (التحرك مفتوح)', require('../custodyack').state(row2));
  const gate2 = CF.gate('OP-DM');
  N.ok(!(gate2.blocked || []).some((x) => /إقرار/.test(String(x))), 'بوابة التحرك مابقاش فيها شرط إقرار ناقص', gate2.blocked);
  const DRV = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'driver.js'), 'utf8');
  // ٢٨ ديسمبر ٢٠٢٦ (محمد، ٧:٤٧م عبر main): «إقرار العميل والسواق قبل التحرك يمنع التحرك (مش تحذير)».
  // ده قلب أمر-١٩٣/١ (٢٣ ديسمبر) اللي كان بيحوّله warn — القفل رجع **منع** باسم تدقيق custody_ack_block_move.
  const _blkStart = DRV.indexOf("if (to === 'في الطريق') {");
  const _blkEnd = DRV.indexOf("require('./paygate').guardMove", _blkStart);
  const _blk = (_blkStart >= 0 && _blkEnd > _blkStart) ? DRV.slice(_blkStart, _blkEnd) : '';
  N.ok(/bothOk\(_caRow\)/.test(_blk) && /policy: 'block'/.test(_blk) && /custody_ack_block_move/.test(_blk),
    'بوابة التحرك منع مش warn — custodyack.bothOk + تدقيق custody_ack_block_move (policy: block) زي قرار محمد ٢٨ ديسمبر ٧:٤٧م', _blk ? 'البلوك مالوش منع' : 'مفيش بلوك');
  N.done();
})();
