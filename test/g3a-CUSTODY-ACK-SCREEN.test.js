'use strict';
// CUSTODY-ACK-SCREEN — شاشة العميل بتسجّل custody_client_ack (العمود اللي driver.js بيقراه)،
// وبعدها المنع في مسار السواق يرجع يشتغل (بدل warn).
const N = require('./_named')('CUSTODY-ACK-SCREEN');
const H = require('./_evharness').boot('g3a-custscreen');
(async () => {
  const CF = require('../custodyflow');
  H.ins('parties', { code: 'CD-CS', name: 'عميل الشاشة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-CS', date: '2026-12-01', client: 'CD-CS', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-CS', offer: 'OF-CS', status: 'في الطريق', start_date: '2026-12-02', has_custody: 'نعم', approval: 'معتمد', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  require('../custodyack').ensure();
  H.D.db.prepare("INSERT INTO custody(date,operation,side,amount,notes,created_at) VALUES(?,?,?,?,?,?)").run('2026-12-02','OP-CS','العميل فقط',0,'سجل عهدة للفحص',H.D.now());
  const ck = H.sess(H.user('cs_client', 'portal', { party: 'CD-CS', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/ops/OP-CS/custody-ack', { cookie: ck, body: { signer_name: 'محمد العميل' } });
  N.ok(r.status === 200, 'شاشة العميل سجّلت الإقرار', r.status + ' ' + r.body.slice(0, 200));
  const row = H.D.db.prepare("SELECT custody_client_ack FROM operations WHERE code='OP-CS'").get();
  N.ok(!!(row && row.custody_client_ack), 'العمود custody_client_ack اللي driver.js:232 بيقراه اتكتب', row && row.custody_client_ack);
  const st = require('../custodyack').state(row);
  N.ok(!!(st && st.client), 'حالة الإقرار: العميل أقر', st && { client: st.client, driver: st.driver });
  N.ok(st && !st.driver, 'حالة الإقرار: السواق لسه ما أقرش', st && st.driver);
  const g = CF.gate('OP-CS');
  N.ok(g.ok === false, 'بوابة التحرك لسه مقفولة', g.blocked);
  N.done();
})();
