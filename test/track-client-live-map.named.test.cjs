'use strict';
// TRACK-CLIENT-LIVE-MAP (جزء السيرفر): نقلة العميل الجارية بترجّع آخر موقع ووقته والوصول المتوقع.
const N = require('./_named')('TRACK-CLIENT-LIVE-MAP');
const H = require('./_evharness').boot('named-livemap');
(async () => {
  H.ins('parties', { code: 'CD-M1', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-M1', date: '2026-12-01', client: 'CD-M1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-M1', offer: 'OF-M1', status: 'في الطريق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'الإسكندرية', start_date: '2026-12-02', created_at: H.D.now() });
  H.D.bump && H.D.bump();
  N.req('track').savePoints('OP-M1', [{ lat: 30.3, lng: 31.0, acc: 10, speed: 60, t: Date.now() - 20000 }], {});
  const ck = H.sess(H.user('m_client', 'portal', { party: 'CD-M1', perms: JSON.stringify({ owner: true }) }));
  const r = await H.call('GET', '/api/portal/order/OF-M1', { cookie: ck });
  const t = r.json && (r.json.trucks || []).find((x) => x.code === 'OP-M1');
  N.ok(r.status === 200 && !!t, 'متابعة طلب العميل فيها النقلة', r.status + ' ' + r.body.slice(0, 200));
  const lv = (t && t.live) || {};
  N.ok(lv.lat != null && lv.lng != null, 'آخر موقع', JSON.stringify(lv));
  N.ok(!!lv.at, 'وقت آخر تحديث', JSON.stringify(lv));
  N.ok(!!t && t.eta_min > 0, 'الوصول المتوقع (eta_min)', JSON.stringify(t || {}).slice(0, 220));
  N.done();
})();
