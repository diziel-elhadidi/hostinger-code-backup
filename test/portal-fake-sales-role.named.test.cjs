'use strict';
// PORTAL-FAKE-SALES-ROLE: العميل بيعمل طلب نقل من البوابة — السيرفر لازم يشوف رول المستخدم الحقيقي مش sales.
// بنلف portal.route ونسجّل رول المستخدم اللي البوابة بتبعته لـprepare().
const N = require('./_named')('PORTAL-FAKE-SALES-ROLE');
const H = require('./_evharness').boot('named-portalrole');
const PT = N.req('portal');
const seen = []; const orig = PT.route;
PT.route = function (ctx) {
  const p = ctx.prepare;
  return orig.call(this, Object.assign(ctx, { prepare: (e, input, u, ex, o) => { if (e === 'offers') seen.push(u && u.role); return p(e, input, u, ex, o); } }));
};
(async () => {
  H.ins('parties', { code: 'CD-N1', name: 'عميل بوابة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد', national_id: '29001011234524', phone: '01000000901', is_test: 0 });
  H.ins('attachments', { entity: 'parties', ref_code: 'CD-N1', kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20' });
  const uid = H.user('named_portal', 'portal', { party: 'CD-N1', perms: JSON.stringify({ owner: true, request: true }) });
  H.D.bump && H.D.bump();
  const ck = 'c' + H.sess(uid);
  const FULL = { price_accepted: true, from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا', cargo: 'حديد', deliver_by: '2027-12-30', from_lat: 30.04, from_lng: 31.24, to_lat: 31.20, to_lng: 29.92, calc: 'بالوزن (طن)', ins_type: 'uninsured', pay_terms: 'فوري', need_waybill: 'لا', unit: 'طن', unload_papers: 'تسليم واتساب', cargo_value: 200000 };
  // ٢٨ ديسمبر ٢٠٢٦: النداء الأول بعد الإقلاع بيستحمل تسخين الموديولات (computeAll على قاعدة فاضية)
  // وبيعدّي مهلة الهارنس ٦ ثواني. بنعمل نداء تسخين واحد مش مقيس، والقياس على النداء اللي بعده.
  await H.call('POST', '/api/portal/requests', { cookie: ck, body: FULL });
  const r = await H.call('POST', '/api/portal/requests', { cookie: ck, body: FULL });
  N.ok(r.status === 200 && r.json && r.json.code, 'العميل عمل طلب نقل من البوابة', r.status + ' ' + (r.body || '').slice(0, 120));
  N.ok(seen.length && !seen.includes('sales'), 'البوابة مابعتتش رول «sales» لـprepare()', 'الرولات=' + JSON.stringify(seen));
  N.done();
})();
