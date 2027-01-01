'use strict';
// _planapi.js — مشترك لتيستات UJ-PLAN «باسم البند»: عميل بوابة + إنشاء خطة من /api/portal/plans (السيرفر الحقيقي).
module.exports = function planapi(code) {
  const N = require('./_named')(code);
  const H = require('./_evharness').boot('plan-' + code.replace(/[^0-9a-z]/gi, ''));
  H.ins('parties', { code: 'CD-P1', name: 'عميل خطط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  // ٣١ ديسمبر ٢٠٢٦: بوابة أوراق العميل (DOCS-GATE-BYPASSED-VIA-PLAN-ORDER) بقت بتشتغل على «اطلب بضغطة» كمان،
  // فالفيكستشر لازم يكون عميل مكتمل الأوراق — وإلا الطلب بيرجع ٤٠٠ والخطة ما بتتقفلش والتيست بيقيس حاجة مش موجودة.
  try { H.ins('attachments', { entity: 'parties', ref_code: 'CD-P1', kind: 'بطاقة الرقم القومي', name: 'fixture-nid.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: new Date().toISOString() }); } catch (e) {}
  // UJ-PLAN-12 (٢٨ ديسمبر): تحويل الخطة لطلب بيمر على بوابة الائتمان، والحد بيتقرا من
  // parties.credit_limit. من غير حد، الطلب بيترفض ٤٠٩ والخطة ما بتتقفلش فالتعديل بيعدّي.
  // الحد فيكستشر للتيست — البوابة نفسها ما اتلمستش.
  try { H.D.db.prepare("UPDATE parties SET credit_limit=500000, credit_days=30 WHERE code='CD-P1'").run(); } catch (e) {}
  const ck = 'c' + H.sess(H.user('named_plan', 'portal', { party: 'CD-P1', perms: JSON.stringify({ owner: true, request: true }) }));
  H.D.bump && H.D.bump();
  const PLAN = { from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا ستارة', cargo_type: 'جاف' };
  const api = (method, sub, body) => H.call(method, '/api/portal/plans' + (sub || ''), { cookie: ck, body, headers: body === undefined ? {} : { 'content-length': String(Buffer.byteLength(JSON.stringify(body))) } });
  // إنشاء خطة — لو الراوت مش موجود، سطر الفشل فيه كود البند ونقفل
  const create = async (extra) => {
    const r = await api('POST', '', Object.assign({}, PLAN, extra || {}));
    if (!N.ok(r.status === 200 && r.json && r.json.id, 'إنشاء خطة نقل من البوابة', r.status + ' ' + r.body.slice(0, 160))) N.done();
    return r.json;
  };
  const show = (r) => r.status + ' ' + r.body.slice(0, 160);
  return { N, H, api, create, show, PLAN };
};
