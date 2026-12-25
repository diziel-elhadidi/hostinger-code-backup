'use strict';
// ============================================================================
// DATA-CARGO-VALUE (قرار محمد ٢٥ ديسمبر · عبر main) — قيمة الشحنة تُسأل في كل طلب.
//   (١) السيرفر بيقبل ويخزّن cargo_value على العرض (مش للتأمين بس).
//   (٢) السيرفر **مش** بيفرضها (مفيش reqNew) — عشان طلبات تطبيق العميل ماتتقفلش قبل ما الخانة تتبني عنده.
//   (٣) الفورم في بوابة الويب بيعرض الخانة دايماً وبيعتبَرها إجبارية (تحقق الفورم نفسه).
//   node test/data-cargo-value-web-field.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('cargoval');
const D = H.D, ins = H.ins, now = D.now();
ins('parties', { code: 'CL-CV', type: 'عميل مباشر', name: 'عميل الشحنة', status: 'نشط', approval: 'معتمد', created_at: now, is_test: 0 });
const boss = H.user('u-boss-cv', 'admin', {});
const ck = H.sess(boss);
try { D.bump(); } catch (e) { }
const base = { client: 'CL-CV', from_place: 'القاهرة', to_place: 'أسوان', price: 2000, tons: 20, trucks_needed: 1, unit: 'طن', pay_terms: 'on_delivery', deliver_by: '2027-01-15', weigh_tol: 0.003, body_type: 'ستاندرد', status: 'جديد' };

(async () => {
  const r1 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { cargo_value: 250000 }) });
  H.ok(r1.status === 200, 'DATA-CARGO-VALUE: العرض اتسجل بقيمة الشحنة', r1.status + ' ' + r1.body.slice(0, 160));
  const row = H.db.prepare("SELECT code, cargo_value, ins_type FROM offers WHERE client='CL-CV' ORDER BY id DESC LIMIT 1").get();
  H.ok(row && Number(row.cargo_value) === 250000, 'DATA-CARGO-VALUE: القيمة متخزنة على العرض حتى لو التأمين مش مؤمّن', JSON.stringify(row));
  const r2 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { to_place: 'قنا' }) });
  H.ok(r2.status === 200, 'DATA-CARGO-VALUE: السيرفر مش بيفرض القيمة (مفيش reqNew) — طلبات التطبيق ماتتقفلش', r2.status + ' ' + r2.body.slice(0, 160));
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok(/const cvFld = fld\('cargo_value', 'قيمة الشحنة \(ج\.م\) \*'/.test(src), 'DATA-CARGO-VALUE: خانة قيمة الشحنة في بوابة الويب بعنوانها الجديد');
  H.ok(!/cvFld\.style\.display = \(w\.ins_type/.test(src), 'DATA-CARGO-VALUE: الخانة مش مخفية ورا شرط التأمين');
  H.ok(/miss\.push\('قيمة الشحنة'\)/.test(src), 'DATA-CARGO-VALUE: تحقق الفورم بيعتبرها إجبارية في كل طلب');
  const meta = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
  H.ok(!/F\('cargo_value','القيمة المعلنة للبضاعة','number',\{[^}]*reqNew/.test(meta), 'DATA-CARGO-VALUE: مفيش reqNew على الحقل في meta (قرار main — بعد ما التطبيق ياخد الخانة)');
  H.done('قيمة الشحنة: خانة ظاهرة وإجبارية في الفورم، ومقبولة ومخزّنة على السيرفر بدون فرض');
})().catch((e) => { console.error(e); process.exit(1); });
