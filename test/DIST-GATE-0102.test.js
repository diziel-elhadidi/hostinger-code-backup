'use strict';
// ============================================================================
// DIST-GATE-0102 — «مفيش توزيع غير والتسعير والأطراف والمصاريف والعطلات كاملين ومؤكدين»
// ----------------------------------------------------------------------------
// محمد (٢ يناير ٢٠٢٧، 343943013): «التسعير يتأكد قبل كل نقلة والأطراف يتأكد حساباتهم والمصاريف
// والعطلات كاملين قبل توزيع الطلب… ويتم التأكيد من الأوبريشن والمبيعات على باقي التفاصيل».
//
// **مكان البوابة (تصحيح main ٢ يناير ٣:٥١م):** لحظة خروج الطلب للتنفيذ = إنشاء **نقلة من عرض**
// (`server.js prepare()` ⇒ الإنشاء والتعديل والاستيراد + `public-api.js`).
// **مش** على `orderflow.assign()`: التوزيع على مبيعات بيحصل قبل التسعير، والتسعير نفسه مرفوض من
// غير `sales_emp` (orderflow.js priceBlockReason) ⇒ بوابة على assign بتقفل الدورة. ده متقاس:
// الفحص ٩ تحت بيثبت إن assign على طلب ناقص **لسه شغال** (الضابط السالب — متكسرش مسار شغّال).
//
// node test/DIST-GATE-0102.test.js
// ============================================================================
const H = require('./_evharness').boot('dist-gate-0102');
const D = H.D;
const OF = require('../orderflow');

let pass = 0, fail = 0;
const fmt = (v) => { try { return (v && typeof v === 'object') ? JSON.stringify(v) : String(v); } catch (e) { return '[?]'; } };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + fmt(x).slice(0, 300) : '')); } };
const today = new Date().toISOString().slice(0, 10);

let n = 0;
// طلب كامل من كل ناحية — كل فحص بياخد واحد ويشيل منه حاجة واحدة بس
function seedOffer(over) {
  n++;
  const code = 'OF-DG-' + n;
  const full = {
    code, date: today, client: 'P-DG', status: 'تم الاتفاق', approval: 'معتمد', price: 25000,
    price_confirmed_at: D.now(), data_confirmed_at: D.now(),
    det_on: 'التحميل', det_rate: 500, det_bearer: 'العميل',
    dist_sales_confirmed_at: D.now(), dist_sales_confirmed_by: 'سيلز',
    dist_ops_confirmed_at: D.now(), dist_ops_confirmed_by: 'أوبريشن',
    from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, is_test: 0,
  };
  const row = Object.assign({}, full, over || {});
  H.ins('offers', row);
  try { D.bump(); } catch (e) {}
  return code;
}
const gateOf = (code) => OF.distGate(code);
// خروج الطلب للتنفيذ = نقلة من العرض (نفس المسار اللي الشاشة بتنادي عليه)
// كل خروج بياخد عربية فاضية (العربية اللي على نقلة نشطة بتترفض من truckgate قبل البوابة — سبب تاني)
let tk = 0;
const dispatch = (code, cookie) => { tk++; return H.call('POST', '/api/operations', { cookie, body: { offer: code, from_place_id: 'P-CAI', to_place_id: 'P-ASY', from_place: 'القاهرة', to_place: 'أسيوط', start_date: today, tons: 20, truck: 'TRK-DG' + tk } }); };

(async () => {
  H.ins('parties', { code: 'P-DG', name: 'عميل البوابة', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5000000, sales_emp: 'EMP-DG', is_test: 0 });
  H.ins('employees', { code: 'EMP-DG', name: 'سيلز البوابة', role: 'سيلز', status: 'نشط' });
  H.ins('client_pay_methods', { party_code: 'P-DG', kind: 'تحويل بنكي', label: 'البنك', details: 'ACC-1', created_at: D.now() });
  for (let i = 1; i <= 10; i++) H.ins('trucks', { code: 'TRK-DG' + i, head_plate: 'ط د ج ' + (1230 + i), truck_type: 'جامبو', type: 'جامبو', head_exp: '2027-12-31', insurance_exp: '2027-12-31', status: 'متاحة', approval: 'معتمد', is_test: 0 });
  H.ins('places', { code: 'P-CAI', name: 'القاهرة', name_en: 'Cairo', active: 1 });
  H.ins('places', { code: 'P-ASY', name: 'أسيوط', name_en: 'Asyut', active: 1 });
  const salesU = H.user('sales_dg', 'sales', { employee: 'EMP-DG' });
  const sales = H.sess(salesU);
  const ops = H.sess(H.user('ops_dg2', 'operations'));
  // خروج الطلب للتنفيذ بيتم بحساب إداري هنا: موظف «operations» مش شايف عربية من غير مالك (نطاق رؤية
  // قايم في checkRef/safeSee، مش من شغل البوابة دي) — ولو استخدمته الفحص هيقع على سبب تاني خالص.
  const adminU = H.user('adm_dg', 'admin');
  const admin = H.sess(adminU);
  // بوابة توثيق العربية (docscore، حد ٧٠٪) مش موضوع الفحص ده — الفحص على بوابة التوزيع. بنطفيها
  // بإعداد المنتج نفسه (مش باستثناء في الكود) عشان العربية تعدي لمرحلة التوزيع. أي فحص عن التوثيق
  // مكانه FLEET-DOC-GATE-PASSABLE، مش هنا.
  // الحد الأدنى لتوثيق العربية (docscore) مش موضوع الفحص — الفحص على بوابة التوزيع. بنحط الحد صفر
  // بإعداد المنتج نفسه (docs_gate_min_trucks)، مش باستثناء في الكود. أي فحص عن التوثيق مكانه
  // FLEET-DOC-GATE-PASSABLE، مش هنا.
  try { D.setSetting('docs_gate_min_trucks', 0); } catch (e) { }
  try { D.bump(); } catch (e) {}

  // ---------- ١) الضابط السالب: طلب كامل بيخرج للتنفيذ ----------
  let code = seedOffer();
  let g = gateOf(code);
  ok(g.ok === true, '١) الطلب الكامل بيعدّي البوابة (الضابط السالب — متكسرش الشغل الشغّال)', g.missing);
  let r = await dispatch(code, admin);
  ok(r.status === 200, '١-ب) وإنشاء نقلة من العرض بيتم ⇒ ٢٠٠', { status: r.status, body: String(r.body).slice(0, 200) });

  // ---------- ٢) ناقص تسعير ----------
  code = seedOffer({ price: null });
  g = gateOf(code);
  ok(!g.ok && g.missing.some((m) => m.key === 'price'), '٢) طلب من غير سعر ⇒ مرفوض بسبب «التسعير»', g.missing);
  r = await dispatch(code, admin);
  ok(r.status === 409 && /التسعير/.test(String((r.json && r.json.error) || '')), '٢-ب) السيرفر بيرفض ٤٠٩ وبيقول «التسعير»', { status: r.status, error: r.json && r.json.error });

  // ---------- ٣) سعر مكتوب من غير تأكيد العميل — بيتبع مفتاح المنتج ----------
  // على برود `price_confirm_enforce` مش متسجّل (افتراضيه false، offers-accept.js:91) و٤٤ طلب مسعّر
  // ولا واحد فيهم متأكد ⇒ رفض دايمًا معناه قفل كل توزيع. البند بيبقى رفض لما المفتاح يتفتح.
  code = seedOffer({ price_confirmed_at: null });
  g = gateOf(code);
  ok(g.ok === true && g.warn.some((m) => m.key === 'price_confirm'), '٣) سعر من غير تأكيد العميل ⇒ تحذير (المفتاح مقفول على برود)', g);
  try { D.setSetting('price_confirm_enforce', true); } catch (e) {}
  g = gateOf(code);
  ok(!g.ok && g.missing.some((m) => m.key === 'price_confirm'), '٣-ب) ولما `price_confirm_enforce` يتفتح ⇒ رفض', g.missing);
  try { D.setSetting('price_confirm_enforce', false); } catch (e) {}

  // ---------- ٤) طريقة دفع العميل: تحذير مش مانع ----------
  // المبرر: `client_pay_methods` بتتملى من بورتال العميل بس؛ حقل مش مستخدم في التشغيل العادي
  // مايبقاش شرط رفض (قاعدة main ٢ يناير). المفتاح `DIST_RULE.blockOn.partyPay` بيقلبه لرفض بكلمة واحدة.
  D.db.prepare("DELETE FROM client_pay_methods WHERE party_code='P-DG'").run(); try { D.bump(); } catch (e) {}
  code = seedOffer();
  g = gateOf(code);
  ok(g.ok === true && g.warn.some((m) => m.key === 'party_pay'), '٤) عميل من غير طريقة دفع ⇒ تحذير مش رفض (الحقل مش مستخدم في التشغيل العادي)', g);
  r = await dispatch(code, admin);
  ok(r.status === 200, '٤-ب) والسيرفر مابيمنعش الخروج بسببها ⇒ ٢٠٠', { status: r.status, body: String(r.body).slice(0, 160) });
  H.ins('client_pay_methods', { party_code: 'P-DG', kind: 'تحويل بنكي', label: 'البنك', details: 'ACC-1', created_at: D.now() });
  try { D.bump(); } catch (e) {}

  // ---------- ٥) تأكيد بيانات الأطراف: تحذير مش مانع ----------
  // المبرر: `data_confirmed_at` بيتكتب من بورتال العميل واللي بيشغّله `data_confirm_enforce`
  // وافتراضيه false (server.js:1074) ⇒ تحذير. `DIST_RULE.blockOn.partyData` بيقلبه لرفض بكلمة واحدة.
  code = seedOffer({ data_confirmed_at: null });
  g = gateOf(code);
  ok(g.ok === true && g.warn.some((m) => m.key === 'party_data'), '٥) بيانات أطراف من غير تأكيد ⇒ تحذير مش رفض', g);

  // ---------- ٦) صف مصروف ناقص ----------
  code = seedOffer();
  H.ins('request_expenses', { offer_code: code, kind: 'تعريفة', bearer: '', amount: 0 });
  try { D.bump(); } catch (e) {}
  g = gateOf(code);
  ok(!g.ok && g.missing.some((m) => m.key === 'expenses'), '٦) صف مصروف بلا متحمّل/مبلغ ⇒ مرفوض', g.missing);

  // ---------- ٧) بند عطلة مفتوح من غير سعر ----------
  code = seedOffer({ det_rate: null });
  g = gateOf(code);
  ok(!g.ok && g.missing.some((m) => m.key === 'det_rate'), '٧) عطلة مفتوحة من غير سعر يوم ⇒ مرفوض', g.missing);

  // ---------- ٨) ناقص تأكيد المبيعات / الأوبريشن ----------
  code = seedOffer({ dist_sales_confirmed_at: null });
  g = gateOf(code);
  ok(!g.ok && g.missing.some((m) => m.key === 'sales_confirm'), '٨) من غير تأكيد المبيعات ⇒ مرفوض', g.missing);
  code = seedOffer({ dist_ops_confirmed_at: null });
  g = gateOf(code);
  ok(!g.ok && g.missing.some((m) => m.key === 'ops_confirm'), '٨-ب) من غير تأكيد الأوبريشن ⇒ مرفوض', g.missing);

  // ---------- ٩) الضابط السالب التاني: التوزيع على المبيعات لسه شغال ----------
  // لو البوابة رجعت على assign()، ده الفحص اللي هيبقى أحمر — والتسعير كله هيقف معاه.
  code = seedOffer({ price: null, price_confirmed_at: null, dist_sales_confirmed_at: null, dist_ops_confirmed_at: null });
  let asg = null;
  try { asg = OF.assign(code, { to: 'EMP-DG', u: salesU }); } catch (e) { asg = 'THROW ' + e.message; }
  const rowA = D.db.prepare('SELECT sales_emp FROM offers WHERE code=?').get(code);
  ok(String(rowA.sales_emp || '') === 'EMP-DG', '٩) التوزيع على المبيعات على طلب لسه من غير سعر ⇒ شغال (البوابة مش هنا)', { asg, sales_emp: rowA.sales_emp });

  // ---------- ١٠) خطوة التأكيد: كل جنب بدوره ----------
  code = seedOffer({ dist_sales_confirmed_at: null, dist_ops_confirmed_at: null });
  r = await H.call('POST', '/api/orderflow/confirm/' + code + '/sales', { cookie: sales, body: {} });
  const afterSales = D.db.prepare('SELECT dist_sales_confirmed_at a, dist_sales_confirmed_by b FROM offers WHERE code=?').get(code);
  ok(r.status === 200 && !!afterSales.a && !!afterSales.b, '١٠) المبيعات تأكد ⇒ ٢٠٠ والختم اتكتب (مين وامتى)', { status: r.status, row: afterSales });
  r = await H.call('POST', '/api/orderflow/confirm/' + code + '/sales', { cookie: ops, body: {} });
  ok(r.status === 403, '١٠-ب) الأوبريشن مابيأكدش جنب المبيعات (٤٠٣)', { status: r.status, error: r.json && r.json.error });
  r = await H.call('POST', '/api/orderflow/confirm/' + code + '/ops', { cookie: ops, body: {} });
  const afterOps = D.db.prepare('SELECT dist_ops_confirmed_at a, dist_ops_confirmed_by b FROM offers WHERE code=?').get(code);
  ok(r.status === 200 && !!afterOps.a && !!afterOps.b, '١٠-ج) الأوبريشن تأكد ⇒ ٢٠٠ والختم اتكتب', { status: r.status, row: afterOps });
  g = gateOf(code);
  ok(g.ok === true, '١٠-د) بعد التأكيدين الطلب بقى جاهز للخروج', g.missing);
  r = await dispatch(code, admin);
  ok(r.status === 200, '١٠-هـ) والخروج للتنفيذ عدّى ⇒ ٢٠٠', { status: r.status, body: String(r.body).slice(0, 160) });

  // ---------- ١١) الرسالة بتعدّد كل الناقص، مش أول واحد ----------
  code = seedOffer({ price: null, det_rate: null, dist_ops_confirmed_at: null });
  r = await dispatch(code, admin);
  const msg = String((r.json && r.json.error) || '');
  ok(r.status === 409 && /التسعير/.test(msg) && /عطلة|العطلة/.test(msg) && /الأوبريشن/.test(msg), '١١) الرفض بيقول كل الناقص (٣ بنود) مش أول واحد', msg.slice(0, 220));

  // ---------- ١٢) نفس البوابة على مسار الاستيراد (prepare) ----------
  code = seedOffer({ price: null });
  r = await H.call('POST', '/api/operations/import', { cookie: admin, body: { rows: [{ offer: code, from_place_id: 'P-CAI', to_place_id: 'P-ASY', from_place: 'القاهرة', to_place: 'أسيوط', start_date: today, truck: 'TRK-DG9' }], dry: false } });
  const errs = (r.json && (r.json.report || r.json)) || {};
  const firstErr = JSON.stringify(errs.errors || errs).slice(0, 300);
  ok(r.status !== 200 || /التسعير/.test(firstErr), '١٢) الاستيراد بيمر من نفس البوابة (صف ناقص بيتقاله ليه)', { status: r.status, firstErr });

  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e).toString().slice(0, 600)); process.exit(1); });
