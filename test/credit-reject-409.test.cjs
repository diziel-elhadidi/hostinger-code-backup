// CREDIT-STATUS-409 — توحيد الترميز: رفض الائتمان ٤٠٩ (تعارض)، و٤٠٠ للبيانات الناقصة/الغلط بس.
// الفحص على المسار الحقيقي POST /api/offers: عميل ائتمانه صفر + «آجل» ⇒ ٤٠٩ بكود CREDIT_LIMIT،
// والبيانات الغلط (سعر صفر) تفضل ٤٠٠.
const H = require('./_evharness').boot('credit409');
const D = H.D;

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
  const adm = H.user('adm_409', 'admin');
  const ck = H.sess(adm);
  try { D.db.prepare("INSERT OR REPLACE INTO employees(code,name,role,status,created_at) VALUES('EM-002','سيلز واحد','سيلز','نشط',?)").run(new Date().toISOString()); } catch (e) {}
  H.ins('parties', { code: 'CZ-409', name: 'عميل صفر ائتمان', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0, is_test: 0 });
  for (const k of ['السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: 'CZ-409', name: k + '.pdf', kind: k, review: 'معتمد', stored: 'seed', is_test: 0 });
  D.bump();
  const base = { client: 'CZ-409', from_place: 'القاهرة', to_place: 'أسيوط', owner_id: 'EM-002', sales_emp: 'EM-002', trucks_needed: 1, unit: 'عربية', calc: 'بالنقلة (مبلغ مقطوع)', deliver_by: '2027-12-30', weigh_tol: 0.003, tons: 20 };

  const r1 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'credit' }) });
  let b1 = {}; try { b1 = JSON.parse(r1.body); } catch (e) {}
  ok('رفض ائتماني على POST /api/offers = ٤٠٩ (مش ٤٠٠)', r1.status === 409, { status: r1.status, body: String(r1.body).slice(0, 160) });
  ok('الرد فيه كود CREDIT_LIMIT', b1.code === 'CREDIT_LIMIT', b1.code);
  ok('والرسالة ائتمانية بالعربي', /الجدارة الائتمانية/.test(String(b1.error || '')), String(b1.error || '').slice(0, 100));

  // بيانات ناقصة (مفيش مكان تفريغ) ⇒ ٤٠٠ زي ما هي (الفرق بين «بيانات غلط» و«رفض ائتماني»)
  const b2 = Object.assign({}, base, { price: 6000, pay_terms: 'credit' }); delete b2.to_place;
  const r2 = await H.call('POST', '/api/offers', { cookie: ck, body: b2 });
  ok('بيانات ناقصة ⇒ ٤٠٠ (مش ٤٠٩)', r2.status === 400, { status: r2.status, body: String(r2.body).slice(0, 140) });

  const r3 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign({}, base, { price: 6000, pay_terms: 'on_delivery' }) });
  ok('الكاش/عند التسليم بيعدّي (٢٠٠)', r3.status === 200, { status: r3.status, body: String(r3.body).slice(0, 120) });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
