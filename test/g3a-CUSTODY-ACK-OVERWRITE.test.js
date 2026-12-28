'use strict';
// CUSTODY-ACK-OVERWRITE — إقرار العميل المكرر لازم يترفض (409) ومايكتبش فوق الإقرار الموقّع.
// العيب: الحماية في custodyack.js بس، ومسار custodyflow (اللي الشاشة بتنادي عليه) بيلغي القديم ويكتب جديد.
const N = require('./_named')('CUSTODY-ACK-OVERWRITE');
const H = require('./_evharness').boot('g3a-custover');
(async () => {
  const CF = require('../custodyflow');
  require('../custodyack').ensure();
  H.ins('parties', { code: 'CD-CO', name: 'عميل العهدة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-CO', date: '2026-12-01', client: 'CD-CO', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-CO', offer: 'OF-CO', status: 'في الطريق', start_date: '2026-12-02', has_custody: 'نعم', approval: 'معتمد', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  H.D.db.prepare("INSERT INTO custody(date,operation,side,amount,notes,created_at) VALUES(?,?,?,?,?,?)").run('2026-12-02','OP-CO','العميل فقط',0,'سجل عهدة للفحص',H.D.now());
  const first = CF.recordClientAck('OP-CO', { mode: 'electronic', signer_kind: 'client', signer_name: 'محمد العميل', signer_role: 'العميل', by_user: 'test' });
  N.ok(!!first && !!first.id, 'الإقرار الأول اتسجل', JSON.stringify(first && first.id));
  let err = null;
  try { CF.recordClientAck('OP-CO', { mode: 'electronic', signer_kind: 'client', signer_name: 'حد تاني', signer_role: 'العميل', by_user: 'test' }); } catch (e) { err = e; }
  N.ok(!!err, 'الإقرار المكرر اترفض (مش 200 بيكتب فوق الموقّع)', err ? String(err.message).slice(0, 120) : 'اتقبل واتسجل');
  N.ok(!!err && (err.status === 409 || /مسجّل|مسبق|already/.test(String(err.message))), 'الرفض بكود 409/رسالة «مسجّل بالفعل»', err && (err.status + ' ' + err.message).slice(0, 160));
  const live = H.D.db.prepare("SELECT id, signer_name, void FROM custody_acks WHERE operation='OP-CO' AND party='client' AND void=0").all();
  N.ok(live.length === 1, 'إقرار ساري واحد بس', live.length);
  N.ok(live.length === 1 && live[0].id === first.id && live[0].signer_name === 'محمد العميل', 'الإقرار الموقّع الأول ما اتغيّرش', JSON.stringify(live));
  N.done();
})();
