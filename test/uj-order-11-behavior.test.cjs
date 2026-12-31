'use strict';
// UJ-ORDER-11 — القيمة المعلنة للبضاعة: الفحص ده بيقيس السلوك (POST حقيقي على السيرفر)،
// مش مطابقة نص سطر في الكود. ٣١ ديسمبر ٢٠٢٦ (أمر main): الحارس في portal.js بقى أشد —
// القيمة المعلنة إجبارية على كل طلب مش على المؤمَّن بس.
const H = require('./_evharness').boot('order11b');
const N = require('./_named')('UJ-ORDER-11');
H.ins('parties', { code: 'CD-O11', name: 'عميل طلب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
try { H.D.db.prepare("UPDATE parties SET credit_limit=500000, credit_days=30 WHERE code='CD-O11'").run(); } catch (e) {}
try {
  H.ins('attachments', { entity: 'parties', ref_code: 'CD-O11', kind: 'بطاقة الرقم القومي', name: 'nid.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: new Date().toISOString() });
} catch (e) {}
const ck = H.sess(H.user('named_order11', 'portal', { party: 'CD-O11', perms: JSON.stringify({ owner: true, request: true }) }));
const post = (body) => H.call('POST', '/api/portal/requests', { cookie: ck, body, headers: { 'content-length': String(Buffer.byteLength(JSON.stringify(body))) } });
(async () => {
  const base = { from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, truck_type: 'تريلا ستارة', ins_type: 'insured',
    from_lat: 30.0444, from_lng: 31.2357, to_lat: 31.2001, to_lng: 29.9187, from_desc: 'القاهرة', to_desc: 'الإسكندرية', calc: 'بالوزن (طن)',
    deliver_by: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10) };
  const r1 = await post(base);
  N.ok(r1.status === 400 && /القيمة المعلنة/.test(String(r1.body)), 'طلب مؤمَّن بلا قيمة معلنة ⇒ ٤٠٠', r1.status + ' ' + String(r1.body).slice(0, 200));
  const r2 = await post(Object.assign({}, base, { cargo_value: 500000 }));
  // نفس الطلب بقيمة معلنة: سبب الرفض بتاع القيمة لازم يختفي (بوابات تانية ممكن ترد لأسبابها — مش موضوعنا هنا)
  N.ok(!/القيمة المعلنة/.test(String(r2.body)), 'وبقيمة معلنة ⇒ مفيش رفض بسبب القيمة المعلنة', r2.status + ' ' + String(r2.body).slice(0, 200));
  N.done();
})();
