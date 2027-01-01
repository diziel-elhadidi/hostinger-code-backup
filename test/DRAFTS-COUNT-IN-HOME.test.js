'use strict';
// ============================================================================
// DRAFTS-COUNT-IN-HOME — المستخدم يشوف مسوداته قبل ما الحد يقفل عليه.
//   GET /api/portal/home لازم يرجّع drafts_count (رقم، صفر لما مفيش) وdrafts (أكواد).
//   التشغيل: node test/DRAFTS-COUNT-IN-HOME.test.js
// ============================================================================
const H = require('./_evharness').boot('draftcount');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 200))); } };
const J = (r) => { try { return JSON.parse(String(r.body)); } catch (e) { return null; } };

H.ins('parties', { code: 'CL-DC1', name: 'عميل عدّاد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('attachments', { entity: 'parties', ref_code: 'CL-DC1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
const uid = H.user('dc.client', 'portal', { party: 'CL-DC1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);

(async () => {
  const h0 = await H.call('GET', '/api/portal/home', { cookie: ck }); const j0 = J(h0);
  ok(h0.status === 200, '١) home ⇒ ٢٠٠', h0.status);
  ok(j0 && j0.drafts_count === 0, '٢) من غير مسودات ⇒ drafts_count = 0 (رقم مش null)', j0 && j0.drafts_count);

  const d1 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: { truck_type: 'تريلا ستارة' } });
  let code = ''; try { code = JSON.parse(String(d1.body)).code || ''; } catch (e) { }
  const h1 = await H.call('GET', '/api/portal/home', { cookie: ck }); const j1 = J(h1);
  ok(j1 && j1.drafts_count === 1, '٣) بعد مسودة ⇒ drafts_count = 1', j1 && j1.drafts_count);
  ok(j1 && Array.isArray(j1.drafts) && j1.drafts.includes(code), '٤) والكود موجود في drafts', j1 && JSON.stringify(j1.drafts));

  const del = await H.call('DELETE', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  ok(del.status === 200, '٥) مسح المسودة ⇒ ٢٠٠', del.status);
  const h2 = await H.call('GET', '/api/portal/home', { cookie: ck }); const j2 = J(h2);
  ok(j2 && j2.drafts_count === 0, '٦) بعد المسح ⇒ drafts_count رجع ٠', j2 && j2.drafts_count);

  console.log('\nDRAFTS-COUNT-IN-HOME: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
