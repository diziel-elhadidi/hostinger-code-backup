'use strict';
// P04 · OFFER-NO-PAY-TERMS — شروط السداد ووسيلة السداد إجباريين على الطلب/العرض من **السيرفر**.
// قرار محمد ٣١ ديسمبر ٢٠٢٦ (بند الشيت 2241 = QUICK-ORDER-PAY-TERMS-REQUIRED):
//   • pay_terms و pay_method إجباريين على العرض/الطلب (إنشاء وتعديل).
//   • pay_method مقصور على القايمة الموحّدة.
//   • العروض القديمة اللي اتسجلت بدون شروط تتسيب زي ما هي لحد أول تعديل، وساعتها تُطلب. مفيش تصحيح جماعي.
//   • الفواتير مش داخلة في الإجبار.
// الدليل: كل فحص بينادي الـAPI الحقيقي على سيرفر شغّال ويقرا الصف من قاعدة البيانات.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04terms');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO parties(code,name,type,phone,credit_limit,credit_days,created_at,updated_at) VALUES('CL-TM','عميل الشروط','عميل مباشر','01000001616',500000,30,?,?)").run(now, now);

  const H2 = { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' };
  const post = async (b) => { const r = await fetch(s.base + '/api/offers', { method: 'POST', headers: H2, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 300) }; };
  const put = async (code, b) => { const r = await fetch(s.base + '/api/offers/' + encodeURIComponent(code), { method: 'PUT', headers: H2, body: JSON.stringify(b) }); return { st: r.status, t: (await r.text()).slice(0, 300) }; };
  const base = { client: 'CL-TM', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'جاف', tons: 20, unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price: 5000, date: '2026-12-31', deliver_by: '2026-12-31', weigh_tol: 0.003 };

  // ١) من غير شروط سداد خالص ⇒ رفض
  const noTerms = await post(Object.assign({}, base));
  console.log('  (بدون pay_terms: ' + noTerms.st + ' ' + noTerms.t.slice(0, 120) + ')');
  ok(noTerms.st === 400, 'عرض من غير شروط سداد بيترفض من السيرفر', 'status=' + noTerms.st);

  // ١ب) وسيلة سداد بس، من غير شروط ⇒ رفض بسبب الشروط نفسها (مش بسبب الوسيلة)
  const termsOnly = await post(Object.assign({}, base, { pay_method: 'كاش' }));
  console.log('  (وسيلة من غير pay_terms: ' + termsOnly.st + ' ' + termsOnly.t.slice(0, 120) + ')');
  ok(termsOnly.st === 400 && /الدفع|السداد/.test(termsOnly.t) && !/وسيلة/.test(termsOnly.t), 'شروط السداد نفسها إجبارية (رسالة عن ميعاد الدفع)', termsOnly.st + ' ' + termsOnly.t.slice(0, 80));

  // ٢) شروط سداد بس، من غير وسيلة ⇒ رفض
  const noMethod = await post(Object.assign({}, base, { pay_terms: 'immediate' }));
  console.log('  (بدون pay_method: ' + noMethod.st + ' ' + noMethod.t.slice(0, 120) + ')');
  ok(noMethod.st === 400, 'عرض من غير وسيلة سداد بيترفض', 'status=' + noMethod.st);

  // ٣) وسيلة سداد مش من القايمة ⇒ رفض (البوابة كانت بتقبل أي نص قبل ٢٢ ديسمبر)
  const badMethod = await post(Object.assign({}, base, { pay_terms: 'immediate', pay_method: 'شيك مؤجل ٩٠ يوم' }));
  console.log('  (وسيلة مش في القايمة: ' + badMethod.st + ' ' + badMethod.t.slice(0, 120) + ')');
  ok(badMethod.st === 400, 'وسيلة سداد مش من القايمة بتترفض', 'status=' + badMethod.st);

  // ٤) الاتنين صح ⇒ يتسجل، والقيم بتتحفظ
  const good = await post(Object.assign({}, base, { pay_terms: 'immediate', pay_method: 'بطاقة' }));
  console.log('  (سليم: ' + good.st + ' ' + good.t.slice(0, 140) + ')');
  ok(good.st === 200 || good.st === 201, 'عرض بشروط ووسيلة معتمدين بيتسجل', 'status=' + good.st);
  const saved = s.D.db.prepare("SELECT code, pay_terms, pay_method FROM offers WHERE pay_method='بطاقة' ORDER BY id DESC LIMIT 1").get();
  ok(!!saved && saved.pay_terms === 'immediate', 'شروط السداد اتحفظت على الصف', JSON.stringify(saved || null));

  // ٥) عرض قديم (اتسجل قبل الإجبار) ⇒ يتسيب زي ما هو، ويتطلب عند أول تعديل
  const code = 'ORD-LEGACY-T1';
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,status,price,unit,calc,qty_plan,pay_terms,pay_method,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(code, '2026-12-01', 'CL-TM', 'القاهرة', 'أسوان', 'مسجل', 4000, 'طن', 'بالوزن (طن)', 20, null, null, now, now);
  const legacy = s.D.db.prepare('SELECT pay_terms,pay_method FROM offers WHERE code=?').get(code);
  ok(legacy && legacy.pay_terms == null, 'العرض القديم بدون شروط فضل زي ما هو (مفيش تصحيح جماعي)', JSON.stringify(legacy || null));
  const editLegacy = await put(code, { notes: 'أول تعديل', unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20 });
  console.log('  (تعديل عرض قديم: ' + editLegacy.st + ' ' + editLegacy.t.slice(0, 120) + ')');
  ok(editLegacy.st === 400, 'أول تعديل على عرض قديم من غير شروط بيترفض', 'status=' + editLegacy.st);
  const editOk = await put(code, { notes: 'أول تعديل', unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, pay_terms: 'credit30', pay_method: 'تحويل بنكي' });
  console.log('  (تعديل بشروط: ' + editOk.st + ' ' + editOk.t.slice(0, 120) + ')');
  ok(editOk.st === 200, 'نفس التعديل بشروط ووسيلة بيعدي', 'status=' + editOk.st);

  // ٥ب) تغيير الحالة بس على عرض قديم ⇒ بيعدي (قرار محمد ٣١ ديسمبر ٢٠٢٦: الحركة مرسل ← تفاوض ← تم الاتفاق)
  const code2 = 'ORD-LEGACY-T2';
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,status,price,unit,calc,qty_plan,pay_terms,pay_method,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(code2, '2026-12-01', 'CL-TM', 'القاهرة', 'أسوان', 'جديد', 4000, 'طن', 'بالوزن (طن)', 20, null, null, now, now);
  const st1 = await put(code2, { status: 'مرسل للعميل' });
  const rowSt1 = s.D.db.prepare('SELECT status,pay_terms FROM offers WHERE code=?').get(code2);
  console.log('  (حالة بس: ' + st1.st + ' · المخزون=' + rowSt1.status + ')');
  ok(st1.st === 200 && rowSt1.status === 'مرسل للعميل', 'تغيير الحالة بس على عرض قديم من غير شروط بيعدي', st1.st + ' · ' + rowSt1.status);
  const st2 = await put(code2, { status: 'تفاوض' });
  const rowSt2 = s.D.db.prepare('SELECT status FROM offers WHERE code=?').get(code2);
  ok(st2.st === 200 && rowSt2.status === 'تفاوض', 'الحالة اللي بعدها كمان بتعدي', st2.st + ' · ' + rowSt2.status);
  // ونفس الصف لو الحالة معاها أي حقل تاني ⇒ الإجبار شغال
  const st3 = await put(code2, { status: 'تم الاتفاق', notes: 'مع ملاحظة' });
  const rowSt3 = s.D.db.prepare('SELECT status FROM offers WHERE code=?').get(code2);
  console.log('  (حالة + حقل: ' + st3.st + ' · المخزون=' + rowSt3.status + ')');
  ok(st3.st === 400 && rowSt3.status === 'تفاوض', 'حالة مع أي حقل تاني ⇒ الإجبار شغال (الاستثناء حرفي)', st3.st + ' · ' + rowSt3.status);

  // ٦) المسودة مستثناة (معالج الطلب بيحفظ خطوة بخطوة) — الإجبار بيتأجل لحد الإرسال
  const draft = await post(Object.assign({}, base, { status: 'مسودة' }));
  console.log('  (مسودة: ' + draft.st + ' ' + draft.t.slice(0, 120) + ')');
  ok(draft.st === 200 || draft.st === 201, 'المسودة بتتحفظ قبل استكمال خطوات المعالج', 'status=' + draft.st);

  // ٧) الفواتير مش داخلة في الإجبار (قرار: الفواتير القديمة زي ما هي)
  const invEnt = (require('../meta').entities || {}).invoices;
  const invField = invEnt && Array.isArray(invEnt.fields) ? invEnt.fields.find(f => f.k === 'pay_terms') : null;
  ok(!invField || !invField.req, 'حقل شروط السداد على الفاتورة مش إجباري (الفواتير برّه الإجبار)', JSON.stringify(invField || null));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-payterms — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
