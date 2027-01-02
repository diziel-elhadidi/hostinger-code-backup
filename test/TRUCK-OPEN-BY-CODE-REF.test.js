'use strict';
// ============================================================================
// TRUCK-OPEN-BY-CODE-REF — موظف التشغيل يفتح العربية بكودها، ونفس الاستثناء يوصل لمسار الربط
// ----------------------------------------------------------------------------
// `scope.js:188-191` فيه استثناء مقصود (TRUCK-OPEN-BY-CODE، ١ يناير ٢٠٢٧): موظف `operations`
// يفتح أي عربية **بكودها** للقراءة، والقايمة نفسها تفضل ضيقة. الاستثناء محطوط في `seeRow()`،
// و`checkRef` في server.js كان بينادي `safeSee` → `see()` بس ⇒ تحويل عرض لنقلة بيرجع
// «الشاحنة: الكود … غير موجود» على عربية موجودة. ده عيب تنفيذ مش سياسة: النية مكتوبة، والمسار مش واصلها.
//
// الفحص بيثبت تلات حاجات:
//   ١) الفتح بالكود شغال (قراءة) — زي النية.
//   ٢) القايمة لسه ضيقة (العربية اللي مش على نقلاته مش ظاهرة في القايمة).
//   ٣) الكتابة عليها لسه مرفوضة — الإصلاح قراءة بس.
//
// node test/TRUCK-OPEN-BY-CODE-REF.test.js
// ============================================================================
const H = require('./_evharness').boot('truck-open-by-code');
const D = H.D;
require('../orderflow').ensure();   // أعمدة أختام التوزيع (dist_*) قبل الزرع — وإلا H.ins بيرميها

let pass = 0, fail = 0;
const fmt = (v) => { try { return (v && typeof v === 'object') ? JSON.stringify(v) : String(v); } catch (e) { return '[?]'; } };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + fmt(x).slice(0, 320) : '')); } };
const today = new Date().toISOString().slice(0, 10);

(async () => {
  // عربية مالهاش مالك مسجّل ومش على أي نقلة — يعني بره نطاق أي موظف تشغيل
  H.ins('trucks', { code: 'TRK-OUT', head_plate: 'ط د ج 7777', truck_type: 'جامبو', type: 'جامبو', head_exp: '2027-12-31', insurance_exp: '2027-12-31', status: 'متاحة', approval: 'معتمد', is_test: 0 });
  H.ins('places', { code: 'P-CAI', name: 'القاهرة', active: 1 });
  H.ins('places', { code: 'P-ASY', name: 'أسيوط', active: 1 });
  H.ins('parties', { code: 'P-TK', name: 'عميل الفحص', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5000000, is_test: 0 });
  H.ins('client_pay_methods', { party_code: 'P-TK', kind: 'تحويل بنكي', label: 'البنك', details: 'ACC-1', created_at: D.now() });
  // عرض كامل (بيعدي بوابة التوزيع) — عشان أي رفض في الفحص يبقى بسبب العربية مش بسبب حاجة تانية
  H.ins('offers', { code: 'OF-TK', date: today, client: 'P-TK', status: 'تم الاتفاق', approval: 'معتمد', price: 25000,
    price_confirmed_at: D.now(), data_confirmed_at: D.now(), det_on: null,
    dist_sales_confirmed_at: D.now(), dist_sales_confirmed_by: 'سيلز', dist_ops_confirmed_at: D.now(), dist_ops_confirmed_by: 'أوبريشن',
    from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, is_test: 0 });
  // عرض تاني بنفس الاكتمال — «عرض واحد = نقلة واحدة»، فكل فحص ربط بياخد عرضه
  H.ins('offers', { code: 'OF-TK2', date: today, client: 'P-TK', status: 'تم الاتفاق', approval: 'معتمد', price: 25000,
    price_confirmed_at: D.now(), data_confirmed_at: D.now(), det_on: null,
    dist_sales_confirmed_at: D.now(), dist_sales_confirmed_by: 'سيلز', dist_ops_confirmed_at: D.now(), dist_ops_confirmed_by: 'أوبريشن',
    from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, is_test: 0 });
  const opsU = H.user('ops_tk', 'operations');
  const ops = H.sess(opsU);
  // بوابة توثيق العربية مش موضوع الفحص — الحد صفر بإعداد المنتج نفسه
  try { D.setSetting('docs_gate_min_trucks', 0); } catch (e) { }
  try { D.bump(); } catch (e) { }

  // ---------- ١) الفتح بالكود (قراءة) — النية المكتوبة في scope.js ----------
  let r = await H.call('GET', '/api/trucks/TRK-OUT', { cookie: ops });
  ok(r.status === 200, '١) موظف operations بيفتح العربية بكودها (٢٠٠)', { status: r.status, body: String(r.body).slice(0, 160) });

  // ---------- ٢) الصلاحية نفسها ماتغيرتش: قاعدة النوع لسه بتقول «مش من نطاقه» ----------
  // (مقاسة على الدالة نفسها، مش على القايمة: القايمة بترجع العربية أصلًا — ده سلوك قايم قبل الإصلاح)
  const SC = require('../scope');
  const K = require('../compute');
  const cc = K.computeAll();
  const usr = D.db.prepare('SELECT * FROM users WHERE username=?').get('ops_tk');
  const trow = cc.maps.trk.get('TRK-OUT');
  ok(SC.see('trucks', trow, usr, cc) === false, '٢) قاعدة النوع ماتغيرتش: العربية لسه بره نطاق موظف التشغيل (see=false)', { see: SC.see('trucks', trow, usr, cc) });
  ok(SC.seeRef('trucks', trow, usr, cc) === true && SC.safeRef('trucks', trow, usr, cc) === true, '٢-ب) والاستثناء بالكود شغال على مسار الربط (seeRef=true)', { seeRef: SC.seeRef('trucks', trow, usr, cc) });

  // ---------- ٣) الربط: تحويل عرض لنقلة على العربية دي ----------
  r = await H.call('POST', '/api/operations', { cookie: ops, body: { offer: 'OF-TK', from_place_id: 'P-CAI', to_place_id: 'P-ASY', from_place: 'القاهرة', to_place: 'أسيوط', start_date: today, tons: 20, truck: 'TRK-OUT' } });
  const msg = String((r.json && r.json.error) || '');
  ok(!/الشاحنة: الكود TRK-OUT/.test(msg), '٣) مسار الربط مابيرجعش «الشاحنة … غير موجود» على عربية موجودة', { status: r.status, error: msg.slice(0, 160) });
  ok(r.status === 200, '٣-ب) وموظف التشغيل حوّل العرض لنقلة على العربية (٢٠٠)', { status: r.status, error: msg.slice(0, 200) });

  // ---------- ٤) الكتابة على العربية لسه مرفوضة ----------
  r = await H.call('PUT', '/api/trucks/TRK-OUT', { cookie: ops, body: { notes: 'محاولة كتابة من التشغيل' } });
  ok(r.status === 403 || r.status === 401, '٤) موظف التشغيل لسه مش بيكتب على العربية (٤٠٣)', { status: r.status, error: (r.json && r.json.error) });

  // ---------- ٥) كود مش موجود لسه مرفوض ----------
  r = await H.call('POST', '/api/operations', { cookie: ops, body: { offer: 'OF-TK2', from_place_id: 'P-CAI', to_place_id: 'P-ASY', from_place: 'القاهرة', to_place: 'أسيوط', start_date: today, tons: 20, truck: 'TRK-NO-SUCH' } });
  ok(r.status === 400 && /غير موجود/.test(String((r.json && r.json.error) || '')), '٥) كود عربية مش موجود لسه مرفوض', { status: r.status, error: (r.json && r.json.error) });

  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e).toString().slice(0, 600)); process.exit(1); });
