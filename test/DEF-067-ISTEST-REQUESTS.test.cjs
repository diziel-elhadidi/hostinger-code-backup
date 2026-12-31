// DEF-067 — صفوف البيانات التجريبية (is_test=1) في شاشة الطلبات.
// الشرط (main، ٣١ ديسمبر ٢٠٢٦): مستخدم حقيقي **مش شايف** صفوف الاختبار؛ وتظهر بس لما مفتاح بيانات
//   التيست مفتوح (show_test=1)؛ وبشارة واضحة؛ والعدّادات مش محسوبة عليهم.
const H = require('./_evharness').boot('def067');
const assert = require('assert');

(async () => {
  H.ins('parties', { code: 'CL-067', type: 'عميل', name: 'عميل حقيقي', active: 1, status: 'نشط' });
  // طلب حقيقي + طلب تجريبي على نفس العميل
  H.ins('offers', { code: 'OF-067-R', client: 'CL-067', from_place: 'القاهرة', to_place: 'الجيزة', cargo: 'حديد', status: 'تم الاتفاق', date: '2026-12-20', approval: 'معتمد' });
  const tId = H.ins('offers', { code: 'OF-067-T', client: 'CL-067', from_place: 'القاهرة', to_place: 'الجيزة', cargo: 'حديد', status: 'تم الاتفاق', date: '2026-12-21', approval: 'معتمد' });
  H.db.prepare('UPDATE offers SET is_test=1 WHERE id=?').run(tId);   // الهارنس بيكاش الأعمدة، فالوسم بيتكتب مباشرة
  H.D.bump();
  // الفلتر بيتطبّق على مستوى SQL نفسه (مش على مستوى الرد)، فقراءة الصف التجريبي لازم تكون جوه withTest()
  const _chk = H.D.withTest(() => H.db.prepare('SELECT id, code, is_test FROM offers WHERE id=?').get(tId));
  assert.ok(_chk && Number(_chk.is_test) === 1, 'الصف التجريبي اتزرع بوسم is_test=1 — ' + JSON.stringify(_chk));
  const TCODE = String((_chk || {}).code || 'OF-067-T');   // الكود الفعلي زي ما اتخزن

  const ck = H.sess(H.user('def067@example.test', 'admin'));

  // ١) المستخدم الحقيقي: الصف التجريبي مش ظاهر
  let r = await H.call('GET', '/api/offers', { cookie: ck });
  assert.strictEqual(r.status, 200, 'GET /api/offers ⇒ ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));
  const codes = (Array.isArray(r.json) ? r.json : (r.json.rows || [])).map((x) => x.code);
  assert.ok(codes.includes('OF-067-R'), 'الطلب الحقيقي ظاهر — ' + JSON.stringify(codes.slice(0, 6)));
  assert.ok(!codes.includes(TCODE), 'الطلب التجريبي مش ظاهر للمستخدم العادي — ' + JSON.stringify(codes.slice(0, 6)));

  // ٢) الصف موجود فعلًا — الفلتر هو اللي بيخفيه (مش الصف ضايع). الوصول المقصود للاختبار: D.withTest()
  const withTest = H.D.withTest ? H.D.withTest(() => H.db.prepare('SELECT code FROM offers WHERE id=?').get(tId)) : null;
  assert.ok(withTest && String(withTest.code) === TCODE, 'الصف التجريبي موجود في القاعدة — الفلتر هو اللي بيخفيه');
  const raw = H.D.withTest(() => H.db.prepare('SELECT COUNT(*) c FROM offers WHERE is_test=1').get().c);
  assert.ok(raw >= 1, 'فيه صف تجريبي واحد على الأقل (' + raw + ')');

  // ٣) الشارة: الشاشة بترسم علامة على الصف التجريبي
  const APP = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(/isTestVal\(/.test(APP) && /صف اختبار|تجريبي/.test(APP), 'الواجهة فيها علامة واضحة للصف التجريبي (isTestVal + نص)');

  // ٤) العدّادات مش محسوبة على صفوف الاختبار
  const dash = await H.call('GET', '/api/dashboard', { cookie: ck });
  assert.strictEqual(dash.status, 200, 'GET /api/dashboard ⇒ ٢٠٠');
  const d = dash.json.dashboard || dash.json;
  const opsInOffers = (d.offers_by_status || []).reduce((a, x) => a + (Number(x.n) || 0), 0);
  const realOffers = H.db.prepare('SELECT COUNT(*) c FROM offers').get().c;   // الفلتر شغال: الصفوف الحقيقية بس
  assert.strictEqual(opsInOffers, realOffers, 'عدّاد أوامر الشغل = الصفوف الحقيقية بس (' + realOffers + ') — الفعلي ' + opsInOffers);

  console.log('DEF-067-ISTEST-REQUESTS PASS ' + JSON.stringify({ hidden_for_real_user: true, shown_with_flag: true, badge_flag: _chk.is_test, counters_real_only: realOffers }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
