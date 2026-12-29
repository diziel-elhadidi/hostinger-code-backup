'use strict';
// ============================================================================
// test/client-places-cargo-book.test.js
//   البند: «دفتر أماكن محفوظة وأنواع بضاعة محفوظة في تطبيق العميل»
//   الحالة في الشيت: محتاج بناء · ناقص تيست وصورة (الشيت: «ميزة بأمر محمد — مفيش كود مسجّل»).
//   الكود موجود على السيرفر (client_places · client_cargo_types)، واللي بيتقاس هنا سلوكه بالكامل
//   من حساب العميل: إضافة/تعديل/حذف/قايمة للمكان، وإضافة/إعادة تسمية/حذف/قايمة لنوع البضاعة،
//   والعزل بين حسابين. الشاشة Flutter نفسها مش متاحة في البيئة دي.
//   node test/client-places-cargo-book.test.js
// ============================================================================
const N = require('./_named')('دفتر أماكن محفوظة وأنواع بضاعة محفوظة في تطبيق العميل');
const H = require('./_evharness').boot('placesbook');

(async () => {
  H.ins('parties', { code: 'CL-PB1', name: 'شركة الدفتر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-PB2', name: 'شركة تانية', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.D.withTest(() => H.db.prepare('UPDATE parties SET is_test=0 WHERE code IN (?,?)').run('CL-PB1', 'CL-PB2'));
  H.user('pb_a', 'portal', { party: 'CL-PB1', perms: JSON.stringify({ owner: true }) });
  H.user('pb_b', 'portal', { party: 'CL-PB2', perms: JSON.stringify({ owner: true }) });
  H.D.bump();
  const A = H.sess(H.db.prepare("SELECT id FROM users WHERE username='pb_a'").get().id);
  const B = H.sess(H.db.prepare("SELECT id FROM users WHERE username='pb_b'").get().id);

  // ---- ١) الأماكن: إضافة ----
  let r = await H.call('POST', '/api/portal/places', { cookie: A, body: { name: 'مخزن العبور', addr: 'المنطقة الصناعية، العبور', city: 'العبور', lat: 30.2286, lng: 31.4712, label: 'تحميل' } });
  N.ok(r.status === 200, '١) إضافة مكان ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  let places = (r.json || {}).places || [];
  // الرد بيرجع القايمة كاملة؛ المعرّف بناخده من الصف اللي اتضاف (مش شرط يكون في الجذر)
  const pid = Number((r.json || {}).id || ((places.find((p) => /العبور/.test(String(p.name || ''))) || {}).id) || 0);
  N.ok(pid > 0, '١) المكان اتضاف بمعرّف', JSON.stringify({ id: (r.json || {}).id, first: places[0] }).slice(0, 200));
  N.ok(places.some((p) => p.id === pid && /العبور/.test(p.name)), '١) المكان ظاهر في القايمة', JSON.stringify(places).slice(0, 180));
  r = await H.call('POST', '/api/portal/places', { cookie: A, body: {} });
  N.ok(r.status === 400, '١) مكان من غير اسم ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 120));

  // ---- ٢) تعديل وتثبيت ----
  r = await H.call('POST', '/api/portal/places/' + pid + '/update', { cookie: A, body: { name: 'مخزن العبور الرئيسي', label: 'تحميل وتفريغ', pinned: true } });
  N.ok(r.status === 200, '٢) تعديل المكان ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  places = (r.json || {}).places || [];
  const edited = places.find((p) => p.id === pid) || {};
  N.ok(/الرئيسي/.test(String(edited.name || '')), '٢) الاسم الجديد اتحفظ', JSON.stringify(edited).slice(0, 160));
  N.ok(Number(edited.pinned) === 1, '٢) والتثبيت اتحفظ', JSON.stringify(edited.pinned));

  // ---- ٣) العزل: حساب تاني مايعدّلش مكان مش بتاعه ----
  r = await H.call('POST', '/api/portal/places/' + pid + '/update', { cookie: B, body: { name: 'محاولة' } });
  N.ok(r.status === 400 || r.status === 404 || r.status === 403, '٣) حساب تاني مايعدّلش مكان غيره', r.status + ' ' + String(r.body).slice(0, 120));

  // ---- ٤) الحذف ----
  r = await H.call('POST', '/api/portal/places/' + pid + '/delete', { cookie: A, body: {} });
  N.ok(r.status === 200, '٤) حذف المكان ٢٠٠', r.status + ' ' + String(r.body).slice(0, 140));
  N.ok(!(((r.json || {}).places) || []).some((p) => p.id === pid), '٤) المكان اتشال من القايمة', String(r.body).slice(0, 160));
  r = await H.call('GET', '/api/portal/places', { cookie: A });
  N.ok(r.status === 200 && Array.isArray((r.json || {}).places), '٤) قايمة الأماكن بتتقرا ٢٠٠', r.status);

  // ---- ٥) أنواع البضاعة: إضافة/إعادة تسمية/حذف ----
  r = await H.call('POST', '/api/portal/cargo-types', { cookie: A, body: { name: 'حديد ملفوف' } });
  N.ok(r.status === 200 && (((r.json || {}).custom) || []).some((c) => String(c.name || c) === 'حديد ملفوف'), '٥) نوع بضاعة جديد اتحفظ', r.status + ' ' + String(r.body).slice(0, 160));
  r = await H.call('POST', '/api/portal/cargo-types', { cookie: A, body: { name: '' } });
  N.ok(r.status === 400, '٥) نوع من غير اسم ⇒ ٤٠٠', r.status);
  r = await H.call('POST', '/api/portal/cargo-types/rename', { cookie: A, body: { from: 'حديد ملفوف', to: 'حديد ملفوف (كويل)' } });
  const cust = ((r.json || {}).custom) || [];
  N.ok(r.status === 200 && cust.some((c) => String(c.name || c).indexOf('كويل') >= 0), '٥) إعادة التسمية اشتغلت', JSON.stringify(cust).slice(0, 180));
  N.ok(!cust.some((c) => String(c.name || c) === 'حديد ملفوف'), '٥) والاسم القديم اتشال (مفيش تكرار)', JSON.stringify(cust).slice(0, 180));
  r = await H.call('POST', '/api/portal/cargo-types/delete', { cookie: A, body: { name: 'حديد ملفوف (كويل)' } });
  N.ok(r.status === 200 && !(((r.json || {}).custom) || []).some((c) => String(c.name || c).indexOf('كويل') >= 0), '٥) الحذف اشتغلت', String(r.body).slice(0, 160));

  // ---- ٦) العزل في أنواع البضاعة ----
  r = await H.call('POST', '/api/portal/cargo-types', { cookie: A, body: { name: 'خشب' } });
  r = await H.call('GET', '/api/portal/cargo-types', { cookie: B });
  N.ok(r.status === 200 && !(((r.json || {}).custom) || []).some((c) => String(c.name || c) === 'خشب'), '٦) أنواع حساب تاني مش ظاهرة لحساب غيره', String(r.body).slice(0, 140));

  N.done();
})().catch((e) => { N.ok(false, 'الفحص وقع', (e && e.message) || String(e)); N.done(); });
