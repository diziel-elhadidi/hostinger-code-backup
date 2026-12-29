'use strict';
// ============================================================================
// test/client-account-page-full.test.js
//   البند: «صفحة الحساب في تطبيق العميل كاملة (بياناتي/الأمان/مستنداتي + الباقي)»
//   الحالة في الشيت: محتاج بناء · ناقص تيست وصورة. شاشة Flutter مش متاحة في البيئة دي
//   (ريبو diziel-apps مش مفتوح للوكيل)، فاللي بيتقاس هنا هو **عقد الـAPI اللي الشاشة بتقرا منه**:
//   بياناتي (GET/PUT portal/me) · الأمان (portal/sessions + إلغاء جهاز + خروج من الكل) ·
//   مستنداتي (party-docs بأنواع العميل ومستندات ديزل بعلامة from_company).
//   node test/client-account-page-full.test.js
// ============================================================================
const N = require('./_named')('صفحة الحساب في تطبيق العميل كاملة (بياناتي/الأمان/مستنداتي + الباقي)');
const H = require('./_evharness').boot('acctpage');

(async () => {
  H.ins('parties', { code: 'CL-AC1', name: 'شركة الحساب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01001112222', email: 'acc@example.com', client_class: 'شركة' });
  H.ins('parties', { code: 'CL-AC2', name: 'شركة تانية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.withTest(() => H.db.prepare('UPDATE parties SET is_test=0 WHERE code IN (?,?)').run('CL-AC1', 'CL-AC2'));
  const uid = H.user('ac_client', 'portal', { party: 'CL-AC1', perms: JSON.stringify({ owner: true }), phone: '01001112222' });
  H.user('ac_other', 'portal', { party: 'CL-AC2', perms: JSON.stringify({ owner: true }) });
  H.D.bump();
  const C = H.sess(uid);
  const OTHER = H.sess(H.db.prepare("SELECT id FROM users WHERE username='ac_other'").get().id);
  // جلسة تانية على نفس الحساب (جهاز تاني) — عشان «الأمان» يبقى فيه أكتر من جهاز
  H.ins('sessions', { token: 'ac-dev2', user_id: uid, expires: Date.now() + 86400000 });

  // ---- ١) بياناتي ----
  let r = await H.call('GET', '/api/portal/me', { cookie: C });
  N.ok(r.status === 200, '١) GET portal/me بيرجع ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const me = r.json || {};
  N.ok(!!(me.party || me.name || me.me), '١) الرد فيه بيانات الحساب/الطرف', Object.keys(me).join(',').slice(0, 120));
  N.ok(!!(me.security && typeof me.security === 'object'), '١) وفيه قسم الأمان (جلسات/آخر دخول)', JSON.stringify(me.security || {}).slice(0, 120));

  r = await H.call('PUT', '/api/portal/me', { cookie: C, body: { name: 'شركة الحساب المحدّثة', email: 'new@example.com' } });
  N.ok(r.status === 200, '١) PUT portal/me بيعدّل ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  // PUT portal/me بيكتب الاسم/الموبايل/الإيميل على صف المستخدم، والعنوان/جهة الاتصال على الطرف (portal.js:1712)
  const urow = H.D.withTest(() => H.db.prepare('SELECT name, email FROM users WHERE id=?').get(uid));
  N.ok(String(urow.name).indexOf('المحدّثة') >= 0, '١) الاسم الجديد اتحفظ على الحساب', JSON.stringify(urow));
  N.ok(String(urow.email || '') === 'new@example.com', '١) والإيميل اتحفظ', JSON.stringify(urow.email));
  const r2 = await H.call('PUT', '/api/portal/me', { cookie: C, body: { address: 'القاهرة — مدينة نصر', contact: 'أ. محمد' } });
  const prow = H.D.withTest(() => H.db.prepare("SELECT address, contact FROM parties WHERE code='CL-AC1'").get());
  N.ok(r2.status === 200 && String(prow.address || '').indexOf('القاهرة') >= 0, '١) العنوان بيتحفظ على الطرف', JSON.stringify(prow));

  // ---- ٢) الأمان: الأجهزة + إلغاء جهاز + خروج من الكل ----
  r = await H.call('GET', '/api/portal/sessions', { cookie: C });
  N.ok(r.status === 200, '٢) قايمة الأجهزة ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  const sess = Array.isArray(r.json) ? r.json : ((r.json || {}).sessions || (r.json || {}).devices || []);
  N.ok(sess.length >= 2, '٢) فيه جهازين على الأقل على الحساب', JSON.stringify(sess).slice(0, 200));
  const other = sess.find((s) => s && s.current !== true) || sess[0];
  const rid = other && (other.id || other.device || other.token_id);
  if (rid) {
    r = await H.call('POST', '/api/portal/sessions/' + rid + '/revoke', { cookie: C, body: {} });
    N.ok(r.status === 200, '٢) إلغاء جهاز ٢٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  } else {
    N.ok(false, '٢) مفيش معرّف جهاز في الرد — الشاشة مش هتعرف تلغي', JSON.stringify(sess).slice(0, 200));
  }
  r = await H.call('POST', '/api/portal/me/logout-all', { cookie: C, body: {} });
  N.ok(r.status === 200, '٢) خروج من كل الأجهزة ٢٠٠', r.status + ' ' + String(r.body).slice(0, 120));
  r = await H.call('GET', '/api/portal/me', { cookie: C });
  N.ok(r.status === 200, '٢) والجلسة الحالية فضلت شغالة بعد «خروج من الكل»', r.status);

  // ---- ٣) مستنداتي: أنواع العميل + مستندات ديزل ----
  const CD = require('../clientdocs');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  CD.upload({ u: { role: 'operations', username: 'ops_ac' }, body: { party: 'CL-AC1', kind: 'فاتورة', name: 'فاتورة-١.pdf', data: pdf.toString('base64'), expiry: '2027-06-30' } });
  r = await H.call('GET', '/api/party-docs', { cookie: C });
  N.ok(r.status === 200, '٣) مستنداتي ٢٠٠ للعميل', r.status + ' ' + String(r.body).slice(0, 140));
  const docs = (r.json && r.json.docs) || [];
  const comp = docs.find((d) => d.from_company === true);
  N.ok(!!comp, '٣) مستند ديزل ظاهر عند العميل', JSON.stringify(docs).slice(0, 200));
  N.ok(comp && comp.kind === 'فاتورة' && comp.state === 'معتمد', '٣) بنوعه وحالته معتمد', JSON.stringify(comp || {}).slice(0, 160));
  const ck = (r.json && r.json.company_kinds) || [];
  N.ok(ck.length >= 8, '٣) أنواع مستندات الشركة موجودة في الرد (الشاشة بتفصل القسمين)', JSON.stringify(ck).slice(0, 160));
  const ck2 = (r.json && r.json.kinds) || [];
  N.ok(ck2.length >= 2 && ck2.some((k) => /عقد|بطاقة/.test(k)), '٣) وأنواع مستندات العميل من docreq موجودة كمان', JSON.stringify(ck2).slice(0, 160));

  // ---- ٤) العزل: عميل تاني مابيشوفش مستندات الأول ----
  r = await H.call('GET', '/api/party-docs', { cookie: OTHER });
  N.ok(r.status === 200 && ((r.json || {}).docs || []).length === 0, '٤) عميل تاني مابيشوفش مستندات غيره', r.status + ' ' + String(r.body).slice(0, 120));

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', (e && e.message) || String(e)); N.done(); });
