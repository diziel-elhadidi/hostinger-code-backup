'use strict';
// ============================================================================
// DRAFTS-REACHABLE — المسودات لازم يكون لها مخرج: مسح مسودة (صاحبها، ومسودة بس).
//   العيب: عند ٥ مسودات السيرفر بيرفض أي طلب جديد، ومفيش أي مسار في الواجهة يمسحها.
//   التشغيل: node test/DRAFTS-REACHABLE.test.js
// ============================================================================
const H = require('./_evharness').boot('drafts');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 200))); } };

H.ins('parties', { code: 'CL-DR1', name: 'عميل مسودات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('parties', { code: 'CL-DR2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const idCard = (code) => H.ins('attachments', { entity: 'parties', ref_code: code, kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
idCard('CL-DR1'); idCard('CL-DR2');
const u1 = H.user('dr.client', 'portal', { party: 'CL-DR1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const u2 = H.user('dr.other', 'portal', { party: 'CL-DR2', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck1 = H.sess(u1), ck2 = H.sess(u2);

(async () => {
  // ١) نعمل مسودة
  const d1 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck1, body: { truck_type: 'تريلا ستارة' } });
  let code = ''; try { code = JSON.parse(String(d1.body)).code || ''; } catch (e) { }
  ok(!!code, '١) المسودة اتعملت ورجّعت كود', String(d1.body).slice(0, 160));

  // ٢) عميل تاني مايقدرش يمسحها
  const other = await H.call('DELETE', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck2 });
  ok(other.status === 404, '٢) عميل تاني ⇒ ٤٠٤', other.status);

  // ٣) صاحبها يمسحها
  const del = await H.call('DELETE', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck1 });
  ok(del.status === 200, '٣) صاحبها يمسحها ⇒ ٢٠٠', del.status + ' ' + String(del.body).slice(0, 120));

  // ٤) مش موجودة بعد المسح
  const after = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck1 });
  ok(after.status === 404, '٤) بعد المسح ⇒ ٤٠٤', after.status);

  // ٥) مسح مسودة مش موجودة ⇒ ٤٠٤ (مش ٢٠٠ مجاملة)
  const again = await H.call('DELETE', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck1 });
  ok(again.status === 404, '٥) مسح كود مش موجود ⇒ ٤٠٤', again.status);

  console.log('\nDRAFTS-REACHABLE: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
