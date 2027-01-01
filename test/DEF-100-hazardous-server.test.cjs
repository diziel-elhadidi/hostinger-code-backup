'use strict';
// ============================================================================
// test/DEF-100-hazardous-server.test.cjs — DEF-100 (٣١ ديسمبر ٢٠٢٦)
//   البند: «بضاعة خطرة بتتحقق في التطبيق بس — السيرفر بيقبل شحنة خطرة من أي حد
//   بيكلم الـAPI».
//   الدليل: نفس النداء اللي التطبيق بيعمله على السيرفر مباشرة (من غير واجهة)
//   ببضاعة خطرة ⇒ مرفوض ٤٠٠ HAZARDOUS_NOT_AVAILABLE، ومفيش طلب بيتعمل.
// ============================================================================
const H = require('./_evharness').boot('def100-haz');
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const DOCS = ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي'];

(async () => {
  H.ins('parties', { code: 'CD-HZ1', name: 'عميل مواد خطرة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of DOCS) H.ins('attachments', { entity: 'parties', ref_code: 'CD-HZ1', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('hz_client', 'portal', { party: 'CD-HZ1', perms: JSON.stringify({ owner: true }) }));
  const base = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'أسطوانات غاز', ins_type: 'uninsured', cargo_value: 100000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني' };

  const before = H.D.allRows('offers').length;
  const haz = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, base, { hazardous: true }) });
  H.ok(haz.status === 400, '١) السيرفر بيرفض طلب فيه بضاعة خطرة (مش ٢٠٠)', haz.status + ' ' + String(haz.body).slice(0, 200));
  H.ok(/HAZARDOUS_NOT_AVAILABLE/.test(String(haz.body)) || /خطرة/.test(String(haz.body)), '٢) الرفض بكود/رسالة المواد الخطرة', String(haz.body).slice(0, 200));
  H.ok(H.D.allRows('offers').length === before, '٣) مفيش طلب اتكتب في القاعدة', H.D.allRows('offers').length + ' vs ' + before);

  const haz2 = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, base, { hazardous: 'نعم' }) });
  H.ok(haz2.status === 400, '٤) نفس الرفض لو الإقرار جاي كنص «نعم» (مش بوليَن)', haz2.status + ' ' + String(haz2.body).slice(0, 160));

  const clean = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, base) });
  H.ok(clean.status === 200, '٥) طلب عادي من غير مواد خطرة بيعدّي (الرفض مش عام)', clean.status + ' ' + String(clean.body).slice(0, 300) + ' err=' + String(clean.error || ''));

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
