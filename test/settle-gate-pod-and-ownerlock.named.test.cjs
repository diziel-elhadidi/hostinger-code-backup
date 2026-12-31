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
  // SETTLE-GATE fixture (٣١ ديسمبر ٢٠٢٦): البوابة بتقيس «إثبات تسليم مكتمل» = مستند POD **و** توقيع مستلم
  //   (gates.hasCompletePod). الفيكستشر القديم كان بيحط مستند POD بس، فالفحص التاني كان بيقع على POD_MISSING
  //   وعمره ما وصل لبوابة قفل حق صاحب العربية. توقيع المستلم هنا بيخلي الفحص يقيس اللي اسمه بيقوله.
  try {
    H.ins('bols', { bol_no: 'BOL-TB', seal_no: 'SEAL-TB', verify_code: 'VC-TB', op_code: 'OP-TB', snapshot: '{}', issued_by: 'qa', issued_at: H.D.now(), status: 'صادرة', date: '2026-12-02' });
    const _bol = H.D.withTest ? H.D.withTest(() => H.D.db.prepare("SELECT id FROM bols WHERE op_code='OP-TB'").get()) : H.D.db.prepare("SELECT id FROM bols WHERE op_code='OP-TB'").get();
    H.ins('bol_signatures', { bol_id: (_bol && _bol.id) || 1, version: 1, role: 'receiver', signer_name: 'مستلم', method: 'داخل النظام', signed_at: H.D.now() });
  } catch (e) { console.log('WARN bol fixture: ' + e.message); }
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('t_client', 'portal', { party: 'CD-T1', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const go = (op) => H.call('POST', '/api/portal/shipments/' + op + '/settle-ok', { cookie: ck, body: { ok: true } });
  const a = await go('OP-TA');
  N.ok(a.status === 400 && /إثبات تسليم/.test(a.body), 'من غير POD = 400', a.status + ' ' + a.body.slice(0, 160));
  const b = await go('OP-TB');
  N.ok(b.status === 400 && /حق صاحب العربية/.test(b.body), 'من غير قفل حق صاحب العربية = 400', b.status + ' ' + b.body.slice(0, 160));
  N.done();
})();
