'use strict';
// PORTAL-REQUEST-ROUTE — route طلب نقل للعميل المسجّل من بوابته + بوابة الأوراق على portal/requests.
const N = require('./_named')('PORTAL-REQUEST-ROUTE');
const H = require('./_evharness').boot('g3a-reqroute');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
(async () => {
  H.ins('parties', { code: 'CD-RQ', name: 'عميل الطلب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('rq_client', 'portal', { party: 'CD-RQ', perms: JSON.stringify({ owner: true }) }));
  const body = { from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', cargo_value: 400000, deliver_by: day(10), calc: 'بالوزن (طن)', unload_papers: 'توقيع إلكتروني مجاني', unit: 'طن' };
  const blocked = await H.call('POST', '/api/portal/requests', { cookie: ck, body });
  N.ok(blocked.status === 400 && /ورق|مستند|السجل التجاري|البطاقة/.test(blocked.body), 'من غير أوراق: الطلب بيترفض ببوابة الأوراق', blocked.status + ' ' + blocked.body.slice(0, 200));
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'CD-RQ', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  const ok = await H.call('POST', '/api/portal/requests', { cookie: ck, body });
  N.ok(ok.status === 200 && !!(ok.json && ok.json.code), 'بأوراق مكتملة: الطلب بيتعمل من بوابة العميل', ok.status + ' ' + ok.body.slice(0, 200));
  const code = ok.json && ok.json.code;
  const row = code ? H.D.db.prepare('SELECT code, client FROM offers WHERE code=?').get(code) : null;
  N.ok(!!row && row.client === 'CD-RQ', 'الطلب اتسجل على العميل نفسه في العروض', JSON.stringify(row));
  const one = code ? await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck }) : { status: 0, body: '' };
  N.ok(one.status === 200 && one.body.includes(String(code)), 'الطلب بيتقرا بكوده من البوابة', one.status + ' ' + one.body.slice(0, 160));
  N.done();
})();
