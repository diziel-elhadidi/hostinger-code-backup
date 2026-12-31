'use strict';
// ============================================================================
// test/fuel-price-trip-1231.test.cjs — سعر السولار على النقلة (قرار main ٣١ ديسمبر ٢٠٢٦)
//
//   المطلوب والمفحوص هنا:
//   ١) الإعداد بيتقرا: قيمة (جنيه/لتر) + تاريخ سريان + تاريخ التغييرات.
//   ٢) النقلة بتاخد **snapshot** وقت إنشائها — مش قراءة حيّة.
//   ٣) تغيير الإعداد **مابيغيّرش** نقلة قديمة.
//   ٤) نقلة جديدة بتاخد السعر الجديد.
//   ٥) الحقل الفاضي بيرجع للإعداد الساري **وبيسجّل** إنه استخدم الافتراضي.
//   ٦) النقلة اللي اتعملت قبل ما الإعداد يوجد: الحقل يفضل **فاضي** ومصدره «مش معروف» (ممنوع سعر حديث).
//   ٧) التعديل على النقلة: الإدارة/المالية بس، وكل تعديل على نقلة مقفولة بيتسجل.
//
//   node test/fuel-price-trip-1231.test.cjs
// ============================================================================
const H = require('./_evharness').boot('fuel-price-trip-1231');
const D = H.D;
const FP = require('../fuelprice');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(String(a) === String(b), l, { got: a, want: b });

(async () => {
  const fin = H.user('fin1', 'accountant'); const ck = H.sess(fin);
  const sales = H.user('s1', 'sales_mgr'); const ckS = H.sess(sales);

  // ---------- ١) الإعداد بيتقرا ----------
  console.log('\n== ١) الإعداد');
  FP.set({ price: 12.5, effective: '2026-11-01', reason: 'قرار لجنة التسعير' }, fin);
  const c1 = FP.current();
  eq(c1.price, 12.5, 'السعر الرسمي ١٢٫٥٠ جنيه/لتر');
  eq(c1.effective, '2026-11-01', 'تاريخ السريان ٢٠٢٦-١١-٠١');
  const g = await H.call('GET', '/api/fuel-price', { cookie: ck });
  eq(g.status, 200, 'المسار بيرجّع الإعداد');
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='set_fuel_price' ORDER BY id DESC LIMIT 1").get();
  ok(!!aud, 'التغيير اتسجل في التدقيق');
  const det = (() => { try { return JSON.parse(aud.detail || '{}'); } catch (e) { return {}; } })();
  eq(det.after && det.after.price, 12.5, 'والتدقيق فيه القيمة الجديدة');
  ok(det.before === null || det.before.price == null || det.before.price !== 12.5, 'وفيه القيمة القديمة (كانت فاضية)', det.before);

  // ---------- ٢) النقلة بتاخد snapshot ----------
  console.log('\n== ٢) snapshot على النقلة');
  H.ins('parties', { code: 'CL-F', name: 'عميل سولار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('operations', { code: 'OP-F1', client: 'CL-F', client_name: 'عميل سولار', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 30000, qty: 1, s_rate: 24000, created_at: '2026-11-10T09:00:00.000Z', is_test: 0 });
  D.bump();
  const s1 = FP.snapshotFor('OP-F1');
  eq(s1.price, 12.5, 'النقلة خدت سعر ١١-٠١ (١٢٫٥)');
  eq(s1.source, 'snapshot', 'ومصدره snapshot');
  const row1 = D.db.prepare('SELECT fuel_price_at_trip, fuel_price_source FROM operations WHERE code=?').get('OP-F1');
  eq(row1.fuel_price_at_trip, 12.5, 'القيمة متحفظة على النقلة نفسها');

  // ---------- ٣) تغيير الإعداد مابيغيّرش نقلة قديمة ----------
  console.log('\n== ٣) تغيير الإعداد');
  FP.set({ price: 15.75, effective: '2026-12-01', reason: 'زيادة رسمية' }, fin);
  const row1b = D.db.prepare('SELECT fuel_price_at_trip FROM operations WHERE code=?').get('OP-F1');
  eq(row1b.fuel_price_at_trip, 12.5, 'النقلة القديمة لسه ١٢٫٥ — الإعداد الجديد ما لمسهاش');
  eq(FP.priceFor('OP-F1').price, 12.5, 'والتسعير بيقرا من النقلة مش من الإعداد');

  // ---------- ٤) نقلة جديدة بتاخد السعر الجديد ----------
  console.log('\n== ٤) نقلة جديدة');
  H.ins('operations', { code: 'OP-F2', client: 'CL-F', client_name: 'عميل سولار', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 31000, qty: 1, s_rate: 25000, created_at: '2026-12-05T09:00:00.000Z', is_test: 0 });
  D.bump();
  const s2 = FP.snapshotFor('OP-F2');
  eq(s2.price, 15.75, 'النقلة الجديدة خدت ١٥٫٧٥');
  eq(FP.forDate('2026-11-20').price, 12.5, 'والسعر الساري في ٢٠ نوفمبر لسه ١٢٫٥');

  // ---------- ٥) الحقل الفاضي بيرجع للافتراضي ويسجّل ----------
  console.log('\n== ٥) الفاضي ⇒ الافتراضي + تسجيل');
  D.db.prepare("UPDATE operations SET fuel_price_at_trip=NULL, fuel_price_source=NULL WHERE code='OP-F2'").run();
  const p2 = FP.priceFor('OP-F2');
  eq(p2.price, 15.75, 'رجع للإعداد الساري (١٥٫٧٥)');
  eq(p2.source, 'snapshot', 'واتحفظ snapshot على النقلة من تاريخ إنشائها');
  // الحالة اللي الافتراضي بيتستخدم فيها فعلًا: نقلة مالهاش سعر ساري وقت إنشائها (قبل أول سريان)
  //   وفي نفس الوقت فيه إعداد ساري دلوقتي ⇒ التسعير بياخد الإعداد **وبيسجّل** إنه افتراضي.
  H.ins('operations', { code: 'OP-NOSNAP', client: 'CL-F', client_name: 'عميل سولار', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 22000, qty: 1, s_rate: 17000, created_at: '2026-10-01T09:00:00.000Z', is_test: 0 });
  D.bump();
  const pn = FP.priceFor('OP-NOSNAP');
  eq(pn.price, 15.75, 'النقلة اللي مالهاش سعر وقت الإنشاء بترجع للإعداد الساري');
  eq(pn.source, 'default', 'ومصدرها default');
  const used = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='fuel_price_default_used' AND code='OP-NOSNAP'").get().n;
  eq(Number(used), 1, 'واستخدام الافتراضي اتسجل في التدقيق');

  // ---------- ٦) نقلة قديمة: فاضية ومصدرها مش معروف ----------
  console.log('\n== ٦) نقلة قبل وجود الإعداد');
  H.ins('operations', { code: 'OP-OLD', client: 'CL-F', client_name: 'عميل سولار', status: 'تم التسليم', approval: 'معتمد', c_rate: 20000, qty: 1, s_rate: 16000, created_at: '2026-09-01T09:00:00.000Z', is_test: 0 });
  D.bump();
  const sOld = FP.snapshotFor('OP-OLD');
  eq(sOld.price, null, 'الحقل فضل فاضي — مفيش سعر حديث اتحط');
  eq(sOld.source, 'unknown', 'ومصدره «مش معروف»');
  const rowOld = D.db.prepare('SELECT fuel_price_at_trip, fuel_price_source FROM operations WHERE code=?').get('OP-OLD');
  ok(rowOld.fuel_price_at_trip == null, 'ومفيش قيمة متحفظة على النقلة القديمة');

  // ---------- ٧) التعديل: صلاحيات + تدقيق على المقفولة ----------
  console.log('\n== ٧) تعديل سعر النقلة');
  const deny = await H.call('PUT', '/api/fuel-price/trip/OP-F1', { cookie: ckS, body: { price: 14 } });
  eq(deny.status, 403, 'المبيعات مايعدّلوش سعر النقلة (٤٠٣)');
  const okEdit = await H.call('PUT', '/api/fuel-price/trip/OP-F1', { cookie: ck, body: { price: 13.25 } });
  eq(okEdit.status, 200, 'المالية تعدّل سعر النقلة');
  const closed = await H.call('PUT', '/api/fuel-price/trip/OP-OLD', { cookie: ck, body: { price: 12.5 } });
  eq(closed.status, 200, 'تعديل على نقلة مقفولة بيعدي');
  const audClosed = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='fuel_price_trip_change_closed' AND code='OP-OLD'").get().n;
  eq(Number(audClosed), 1, 'واتسجل كتعديل على نقلة مقفولة');
  const gTrip = await H.call('GET', '/api/fuel-price/trip/OP-F1', { cookie: ck });
  eq(gTrip.status, 200, 'سعر النقلة بيتقرا من الشاشة');
  ok(String(gTrip.body).indexOf('13.25') >= 0, 'وبيرجّع القيمة المعدّلة', String(gTrip.body).slice(0, 120));

  // ---------- ٨) الشاشة ----------
  console.log('\n== ٨) الشاشة (public/app.js)');
  const appSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/سعر السولار وقت النقلة/.test(appSrc), 'سطر «سعر السولار وقت النقلة» موجود في شاشة النقلة');
  ok(/ج\/لتر/.test(appSrc), 'والوحدة «ج/لتر» معروضة');
  ok(/مش مسجل/.test(appSrc), 'والحقل الفاضي بيقول «مش مسجل»');
  ok(/تعديل بيتسجل باسمك/.test(appSrc), 'وفيه تحذير «التعديل بيتسجل باسمك» قبل التعديل');
  ok(/FUEL_FIN_ROLES/.test(appSrc) && /function fuelEditAllowed/.test(appSrc), 'زرار التعديل مربوط بشرط صلاحية');
  const finRoles = (appSrc.match(/const FUEL_FIN_ROLES = \[([^\]]+)\]/) || [])[1] || '';
  ok(/admin/.test(finRoles) && /accountant/.test(finRoles) && /fin_mgr/.test(finRoles), 'والأدوار: admin · accountant · fin_mgr', finRoles);
  ok(!/sales_mgr/.test(finRoles) && !/'sales'/.test(finRoles), 'والمبيعات مش فيهم — الزرار مخفي عنهم');
  ok(/tripFuelBox\(row\)/.test(appSrc), 'والسطر مركّب في تاب «نظرة عامة» على النقلة');
  ok(/fuelPriceSettingsBox\(\)/.test(appSrc), 'وفي الإعدادات بلوك لسعر السولار');
  ok(/آخر تحديث/.test(appSrc) && /تاريخ التغييرات|السريان من/.test(appSrc), 'وبيعرض آخر تحديث ومين غيّره وتاريخ التغييرات');

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
