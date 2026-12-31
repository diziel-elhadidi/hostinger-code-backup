'use strict';
// SETTLE-GATE-POD-AND-OWNERLOCK: العميل مايقفلش التسوية من غير إثبات تسليم ولا قبل قفل حق صاحب العربية.
const N = require('./_named')('SETTLE-GATE-POD-AND-OWNERLOCK');
const H = require('./_evharness').boot('named-settle');
(async () => {
  H.ins('parties', { code: 'CD-T1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  for (const op of ['OP-TA', 'OP-TB']) {
    H.ins('offers', { code: 'OF-' + op, client: 'CD-T1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-01', from_place: 'أ', to_place: 'ب' });
    H.ins('operations', { code: op, offer: 'OF-' + op, status: 'تم التسليم', approval: 'معتمد', start_date: '2026-12-02', created_at: H.D.now() });
  }
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-TB', kind: N.req('compute').POD_KIND, name: 'p.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now() });
  // ٣١ ديسمبر ٢٠٢٦: إثبات التسليم المكتمل = **صورة POD + توقيع المستلم** على البوليصة (payproof.receiverSig).
  // من غير التوقيع، بوابة POD بتقفل الأول ورسالة «حق صاحب العربية» مابتوصلش أصلاً.
  try {
    H.db.prepare("INSERT INTO bols(bol_no,op_code,seal_no,verify_code,snapshot,issued_by,issued_at,is_test) VALUES(?,?,?,?,?,?,?,0)").run('BOL-TB-1', 'OP-TB', 'S-TB-1', 'V-TB-1', '{}', 'test', H.D.now());
    const _b = H.db.prepare('SELECT id FROM bols WHERE op_code=? ORDER BY id DESC LIMIT 1').get('OP-TB');
    H.db.prepare("INSERT INTO bol_signatures(bol_id,role,signer_name,method,version,signed_at) VALUES(?,?,?,?,?,?)").run(_b.id, 'receiver', 'مستلم', 'توقيع', 1, H.D.now());
  } catch (e) { console.log('  (توقيع المستلم: ' + e.message + ')'); }
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('t_client', 'portal', { party: 'CD-T1', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const go = (op) => H.call('POST', '/api/portal/shipments/' + op + '/settle-ok', { cookie: ck, body: { ok: true } });
  const a = await go('OP-TA');
  N.ok(a.status === 400 && /إثبات تسليم/.test(a.body), 'من غير POD = 400', a.status + ' ' + a.body.slice(0, 160));
  const b = await go('OP-TB');
  N.ok(b.status === 400 && /حق صاحب العربية/.test(b.body), 'من غير قفل حق صاحب العربية = 400', b.status + ' ' + b.body.slice(0, 160));
  N.done();
})();
