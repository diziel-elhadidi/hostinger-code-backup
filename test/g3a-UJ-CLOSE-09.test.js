'use strict';
// UJ-CLOSE-09 — الإقفال مع العميل في تطبيقه: العميل يقدر يقفل النقلة من بوابته.
const N = require('./_named')('UJ-CLOSE-09');
const H = require('./_evharness').boot('g3a-close09');
(async () => {
  H.ins('parties', { code: 'CD-C9', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-C9', date: '2026-12-01', client: 'CD-C9', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-C9', offer: 'OF-C9', status: 'تم التسليم', start_date: '2026-12-02', approval: 'معتمد', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main): «مفيش إقفال من غير إثبات تسليم» قاعدة محمد — الإثبات شرط مسبق،
  // ومكانه دورة الشريك (pflow.pod) اللي ليها تيستاتها. الفيكستشر بيحط الإثبات قبل ما يقيس الإقفال نفسه.
  H.D.db.prepare("UPDATE operations SET proof_doc_id=1 WHERE code='OP-C9'").run();
  const ck = H.sess(H.user('c9_client', 'portal', { party: 'CD-C9', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('POST', '/api/portal/shipments/OP-C9/close', { cookie: ck, body: { note: 'استلمت وأقفل' } });
  N.ok(r.status === 200, 'العميل يقفل النقلة من بوابته', r.status + ' ' + r.body.slice(0, 200));
  const row = H.D.db.prepare("SELECT status, closed_by, closed_at FROM operations WHERE code='OP-C9'").get();
  N.ok(!!row && String(row.closed_by || '').length > 0, 'الإقفال اتسجل باسم صاحبه', JSON.stringify(row));
  N.done();
})();
