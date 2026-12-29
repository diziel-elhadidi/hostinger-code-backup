'use strict';
// CLIENT-APP-POD-PROOF — التطبيق يفتح النقلة بكودها (OP-…) على مسار الطلب ويلاقي إثبات التسليم
const N = require('./_named')('CLIENT-APP-POD-PROOF');
const H = require('./_evharness').boot('podproof');
const PARTY = 'CD-POD1';
const OP = 'OP-2026-130056';
const OFF = 'ORD-2026-000194';
H.ins('parties', { code: PARTY, name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
const CK = H.sess(H.user('u_pod_client', 'portal', { party: PARTY, perms: JSON.stringify({ owner: true, request: true, accounts: true }) }));
H.ins('offers', { code: OFF, client: PARTY, status: 'تم الاتفاق', approval: 'معتمد', from_place: 'القاهرة', to_place: 'أسيوط', date: H.D.now().slice(0, 10), tons: 20 });
H.ins('operations', { code: OP, offer: OFF, status: 'تم التسليم', approval: 'معتمد', start_date: H.D.now().slice(0, 10), delivery_date: H.D.now().slice(0, 10), client: PARTY });
H.ins('bols', { bol_no: 'DZL-2026-000164', op_code: OP, version: 1, status: 'valid', snapshot: JSON.stringify({ parties: { receiver: { name: 'مستلم المخزن' } } }), client: PARTY, created_at: H.D.now(), seal_no: 'S1', issued_at: H.D.now(), verify_code: 'V1', issued_by: 'test' });
H.ins('attachments', { entity: 'operations', ref_code: OP, kind: require('../compute').POD_KIND, name: 'pod.jpg', mime: 'image/jpeg', size: 1024, stored: 'x', created_at: H.D.now(), created_by: 'test' });
H.D.bump();

(async () => {
  // ١) الكود اللي التطبيق بيبعته: كود النقلة على مسار الطلب
  let r = await H.call('GET', '/api/portal/requests/' + OP, { cookie: CK });
  N.ok(r.status === 200, 'فتح النقلة بكودها من التطبيق ⇒ ٢٠٠ (مش «الطلب غير موجود»)', r.status + ' ' + String(r.body).slice(0, 200));
  const o = r.json || {};
  N.ok(String(o.code || '').toUpperCase() === OFF, 'والرد هو رد الطلب اللي النقلة بتاعته', String(o.code));
  const kids = o.children || o.trips || o.operations || [];
  N.ok(Array.isArray(kids) && kids.length >= 1, 'وفيه أبناء الطلب (النقلات)', JSON.stringify(Object.keys(o)).slice(0, 200));
  const k = (kids || []).find((x) => String(x.code || '').toUpperCase() === OP) || (kids || [])[0] || {};
  N.ok(Array.isArray(k.pod_docs) && k.pod_docs.length >= 1, 'وفيه مستندات إثبات التسليم (pod_docs)', JSON.stringify(k.pod_docs || {}).slice(0, 200));
  N.ok(String(k.received_by || '') === 'مستلم المخزن', 'وفيه اسم المستلم (received_by)', String(k.received_by));
  N.ok(!!k.pod && typeof k.pod === 'object', 'وفيه حالة إثبات التسليم (pod)', JSON.stringify(k.pod || {}).slice(0, 160));
  N.ok(k.stage_name != null || k.stage != null, 'وفيه مرحلة النقلة للشاشة', JSON.stringify({ stage: k.stage, name: k.stage_name }));

  // ٢) كود مش على العميل ⇒ نفس رد «غير موجود» (مفيش كشف)
  r = await H.call('GET', '/api/portal/requests/OP-NOT-MINE', { cookie: CK });
  N.ok(r.status === 404, 'كود مش على حساب العميل ⇒ ٤٠٤ زي الطلب غير الموجود', r.status + ' ' + String(r.body).slice(0, 140));
  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); N.done(); });
