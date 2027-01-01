'use strict';
// ============================================================================
// test/portal-request-children-pod.test.cjs — إثبات التسليم في أبناء الطلب (طلب main ٢٨ ديسمبر)
// GET /api/portal/requests/:code — كل عنصر في children بياخد:
//   pod        { ok, via: 'pod'|'bol_signature'|null, why }
//   pod_docs   [{ id, name, at }]
//   received_by (من snapshot البوليصة، وإلا null)
// **دليل سلوكي**: نقلة بإثبات ⇒ ok=true والمستند ظاهر والمستلم مذكور · نقلة من غير إثبات ⇒ ok=false مع why.
// التشغيل: node test/portal-request-children-pod.test.cjs
// ============================================================================
const H = require('./_evharness').boot('req-children-pod');

(async () => {
  let pass = 0, fail = 0;
  const ok = (c, l, x) => { if (c) { pass++; console.log('✓ POD-CHILDREN · ' + l); } else { fail++; console.log('✗ POD-CHILDREN · ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

  H.ins('parties', { code: 'CD-PD1', name: 'عميل إثبات', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-PD1', date: '2026-12-01', client: 'CD-PD1', from_place: 'القاهرة', to_place: 'أسوان', status: 'تم الاتفاق', approval: 'معتمد', price: 20000 });
  H.ins('operations', { code: 'OP-PD1', offer: 'OF-PD1', status: 'تم التسليم', approval: 'معتمد', start_date: '2026-12-02', created_at: H.D.now() });
  H.ins('operations', { code: 'OP-PD2', offer: 'OF-PD1', status: 'في الطريق', approval: 'معتمد', start_date: '2026-12-03', created_at: H.D.now() });

  // إثبات تسليم للنقلة الأولى: مستند POD على النقلة + اسم المستلم في البوليصة
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-PD1', kind: require('../compute').POD_KIND, name: 'pod-op-pd1.pdf', mime: 'application/pdf', size: 1024, stored: 'pod-op-pd1.pdf', created_at: H.D.now() });
  // عمود المستلم على البوليصة بيتضاف بهجرة bol.js؛ الهارنس بياخد السكيما زي ما هي، فبنضمنه هنا.
  try { H.db.exec('ALTER TABLE bols ADD COLUMN receiver_name TEXT'); } catch (e) {}
  try { H.ins('bols', { op_code: 'OP-PD1', bol_no: 'BOL-PD1', seal_no: 'SEAL-1', verify_code: 'VC-PD1', snapshot: '{}', issued_by: 'tester', issued_at: H.D.now(), receiver_name: 'محمود المستلم', created_at: H.D.now() }); } catch (e) { console.log('WARN bols insert: ' + e.message); }

  const ck = H.sess(H.user('pod_client', 'portal', { party: 'CD-PD1', perms: JSON.stringify({ accounts: true }) }));
  const r = await H.call('GET', '/api/portal/requests/OF-PD1', { cookie: ck });
  ok(r.status === 200, 'رد الطلب ٢٠٠', r.status + ' ' + String(r.body).slice(0, 200));

  let j = null; try { j = JSON.parse(r.body); } catch (e) {}
  const kids = (j && Array.isArray(j.children)) ? j.children : [];
  ok(kids.length === 2, 'الطلب فيه نقلتين في children', kids.length);
  const a = kids.find((k) => k.code === 'OP-PD1') || {};
  const b = kids.find((k) => k.code === 'OP-PD2') || {};

  ok(a.pod && a.pod.ok === true, 'النقلة اللي عليها POD ⇒ pod.ok=true', JSON.stringify(a.pod));
  ok(a.pod && a.pod.via === 'pod', "pod.via = 'pod' لما الإثبات مستند POD", JSON.stringify(a.pod));
  ok(Array.isArray(a.pod_docs) && a.pod_docs.length === 1 && a.pod_docs[0].name === 'pod-op-pd1.pdf', 'pod_docs فيها المستند المرفوع باسمه', JSON.stringify(a.pod_docs));
  ok(a.pod_docs && a.pod_docs[0] && a.pod_docs[0].id && a.pod_docs[0].at, 'المستند فيه id ووقت رفع');
  ok(a.received_by === 'محمود المستلم', 'received_by من البوليصة', String(a.received_by));

  ok(b.pod && b.pod.ok === false, 'النقلة من غير إثبات ⇒ pod.ok=false', JSON.stringify(b.pod));
  ok(b.pod && typeof b.pod.why === 'string' && b.pod.why.length > 10, 'pod.why بيشرح الناقص', String(b.pod && b.pod.why).slice(0, 80));
  ok(b.received_by === null, 'received_by = null لما مفيش بوليصة', String(b.received_by));
  ok(Array.isArray(b.pod_docs) && b.pod_docs.length === 0, 'pod_docs فاضية لما مفيش مستند', JSON.stringify(b.pod_docs));

  console.log(fail ? '\n✗ ' + fail + ' فشل من ' + (pass + fail) : '\n✓ POD-CHILDREN: ' + pass + ' فحص عدّوا');
  H.done();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
