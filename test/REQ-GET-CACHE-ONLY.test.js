'use strict';
// ============================================================================
// REQ-GET-CACHE-ONLY (١ يناير ٢٠٢٧) — من القاعدة على التيست:
//   ORD-2027-000048 موجود في offers، والعميل صح، ووسم التيست مش بيخفي — و GET بيرجّع ٤٠٤.
// السبب: مسار القراءة `GET /api/portal/requests/<code>` كان بيدوّر في **الكاش بس** (`c.R.offers`)
//   ومفيش قراءة مباشرة. أي صف اتكتب بعد آخر بناء كاش = «الطلب غير موجود» لصاحبه.
// التيست: يبني الكاش، بعدها يكتب صف بـSQL مباشر (زي كتابة اتصال تاني)، وبعدها يقرا بالكود.
// ============================================================================
const H = require('./_evharness').boot('reqgetcache');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 300))); } };

H.ins('parties', { code: 'CL-CG1', name: 'عميل الكاش', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('attachments', { entity: 'parties', ref_code: 'CL-CG1', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
const uid = H.user('cg.client', 'portal', { party: 'CL-CG1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);

(async () => {
  // ١) نبني الكاش: قراءة الصفحة الرئيسية قبل أي كتابة
  const h0 = await H.call('GET', '/api/portal/home', { cookie: ck });
  ok(h0.status === 200, '١) الصفحة الرئيسية اشتغلت (الكاش اتبنى)', h0.status);

  // ٢) كتابة صف مباشرة — بتحاكي كتابة اتصال تاني بعد بناء الكاش
  const code = 'ORD-2027-900001';
  H.db.prepare("INSERT INTO offers (code, client, status, date, from_place, to_place, tons, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(code, 'CL-CG1', 'جديد', '2027-01-01', 'القاهرة', 'الإسكندرية', 20, Date.now());
  const row = H.db.prepare('SELECT code, client, status FROM offers WHERE code=?').get(code);
  ok(!!row, '٢) الصف اتكتب في القاعدة', JSON.stringify(row));

  // ٣) القراءة بالكود — لازم ٢٠٠ مش ٤٠٤
  const g = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  ok(g.status === 200, '٣) قراءة صف مش في الكاش ⇒ ٢٠٠ (مش ٤٠٤)', g.status + ' ' + String(g.body).slice(0, 200));

  // ٣ب) طلب بلا مشروع + حساب ليه scope مشاريع ⇒ لازم يبان في «طلباتي» كمان
  H.ins('projects', { code: 'PRJ-CG1', name: 'مشروع', client: 'CL-CG1', status: 'مفتوح' });
  H.ins('project_members', { project: 'PRJ-CG1', username: 'cg.client', role: 'owner', perms: JSON.stringify({ requests: true }), active: 'نعم' });
  const home2 = await H.call('GET', '/api/portal/home', { cookie: ck });
  let list2 = [];
  try { const j = JSON.parse(String(home2.body)); list2 = (j && (j.requests || (j.data && j.data.requests))) || []; } catch (e) { list2 = []; }
  const codes = list2.map((r) => String(r && (r.code || r.id) || ''));
  ok(codes.indexOf(code) >= 0, '٣ب) الطلب بلا مشروع بيبان في القايمة رغم إن الحساب له scope مشاريع', { got: codes.slice(0, 5), want: code });

  // ٤) وطلب مش موجود فعلًا لازم يفضل ٤٠٤
  const g2 = await H.call('GET', '/api/portal/requests/ORD-2027-999999', { cookie: ck });
  ok(g2.status === 404, '٤) كود مش موجود ⇒ ٤٠٤ (مفيش فتح بالمجاملة)', g2.status);

  // ٥) وملكية الطلب لسه بتتحقق: عميل تاني مايشوفهوش
  H.ins('parties', { code: 'CL-CG2', name: 'عميل تاني', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  H.ins('attachments', { entity: 'parties', ref_code: 'CL-CG2', kind: 'بطاقة الرقم القومي', review: 'معتمد', name: 'id.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: Date.now(), created_by: 'test' });
  const uid2 = H.user('cg.client2', 'portal', { party: 'CL-CG2', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
  const ck2 = H.sess(uid2);
  const g3 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck2 });
  ok(g3.status === 404, '٥) عميل تاني ⇒ ٤٠٤ (الملكية لسه متحققة)', g3.status);

  console.log('\nREQ-GET-CACHE-ONLY: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
