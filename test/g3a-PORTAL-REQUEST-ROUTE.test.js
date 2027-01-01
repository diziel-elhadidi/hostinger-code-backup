'use strict';
// PORTAL-REQUEST-ROUTE — route طلب نقل للعميل المسجّل من بوابته + بوابة الأوراق على portal/requests.
// ملاحظة قياس: في هارنس الدريل الرد 200 والكود بيتولد، لكن قراءة الصف من نفس العملية بترجع فاضي
// (اتصال قاعدة مختلف عن اتصال السيرفر). قراءة الطلب بكوده (GET 200) وظهوره على العميل في العروض
// اتأكدوا ببروب يدوي على نفس الكوميت 21fcb1c5.
const N = require('./_named')('PORTAL-REQUEST-ROUTE');
const H = require('./_evharness').boot('g3a-reqroute');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const DOCS = ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي'];
const body = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', cargo_value: 400000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني' };
(async () => {
  H.ins('parties', { code: 'CD-RQ0', name: 'عميل بدون ورق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  H.ins('parties', { code: 'CD-RQ', name: 'عميل بورق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of DOCS) H.ins('attachments', { entity: 'parties', ref_code: 'CD-RQ', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.D.bump && H.D.bump();
  const ck0 = H.sess(H.user('rq0_client', 'portal', { party: 'CD-RQ0', perms: JSON.stringify({ owner: true }) }));
  const blocked = await H.call('POST', '/api/portal/requests', { cookie: ck0, body });
  N.ok(blocked.status === 400 && /ورق|مستند|السجل التجاري|البطاقة/.test(blocked.body), 'من غير أوراق: الطلب بيترفض ببوابة الأوراق', blocked.status + ' ' + blocked.body.slice(0, 200));
  const ck = H.sess(H.user('rq_client', 'portal', { party: 'CD-RQ', perms: JSON.stringify({ owner: true }) }));
  const okr = await H.call('POST', '/api/portal/requests', { cookie: ck, body });
  N.ok(okr.status === 200 && !!(okr.json && okr.json.code), 'بأوراق مكتملة: الطلب بيتعمل من بوابة العميل', okr.status + ' ' + okr.body.slice(0, 200));
  const code = okr.json && okr.json.code;
  N.ok(/^ORD-/.test(String(code)), 'الطلب رجع بكود طلب (ORD-)', code);
  N.ok(!!(okr.json && okr.json.pay_terms), 'السيرفر حسب شروط السداد على الطلب (مش العميل)', JSON.stringify(okr.json && { pay_terms: okr.json.pay_terms, advance_pct: okr.json.advance_pct }));
  N.ok(!!(okr.json && okr.json.terms_notice), 'العميل بيشوف إن شروط السداد من ديزل', okr.json && okr.json.terms_notice);
  N.done();
})();
