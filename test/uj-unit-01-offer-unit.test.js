'use strict';
// ============================================================================
// test/uj-unit-01-offer-unit.test.js — UJ-UNIT-01
//   العيب: الفورم بياخد خيارات خانة «وحدة الحساب» من calc_units (طرق الحساب) وبيبعتهم في unit،
//   والسيرفر بيتحقق من unit على price_units → ٤٠٠ على كل طلب جديد من الفورم.
//   الحل: القيمة اللي هي طريقة حساب بتتحوّل لوحدة القياس الصح (بالوزن (طن) → طن، بالعدد/مقطوع/إيجار → عربية)،
//   وأي قيمة تانية غلط لسه بتترفض. calc نفسه ما اتغيّرش.
//   node test/uj-unit-01-offer-unit.test.js
// ============================================================================
const H = require('./_evharness').boot('unit01');
const D = H.D;

(async () => {
  const uid = H.user('adm-unit', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'CL-U1', name: 'عميل الوحدة', type: 'عميل مباشر', tax_class: 'شركة' });

  const base = { client: 'CL-U1', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22' };
  const post = (body) => H.call('POST', '/api/offers', { cookie, body });
  const unitOf = (code) => { try { return D.db.prepare('SELECT unit, calc FROM offers WHERE code=?').get(String(code)); } catch (e) { return null; } };
  const codeOf = (r) => (r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code))) || null;

  // ١) اللي الفورم بيبعته بالحرف: طريقة الحساب في خانة الوحدة
  const r1 = await post(Object.assign({}, base, { calc: 'بالوزن (طن)', unit: 'بالوزن (طن)' }));
  H.ok('١) «بالوزن (طن)» في خانة الوحدة مايترفضش بـ٤٠٠', r1.status === 200 || r1.status === 201, r1.status + ' · ' + String(r1.body).slice(0, 220));
  const c1 = codeOf(r1);
  H.ok('١) الطلب اتسجل وله كود', !!c1, r1.body && String(r1.body).slice(0, 160));
  const u1 = c1 ? unitOf(c1) : null;
  H.ok('١) الوحدة اتخزنت «طن» مش «بالوزن (طن)»', !!u1 && u1.unit === 'طن', u1);
  H.ok('١) طريقة الحساب فضلت زي ما هي', !!u1 && u1.calc === 'بالوزن (طن)', u1 && u1.calc);

  // ٢) وحدة قياس صحيحة بتفضل زي ما هي
  const r2 = await post(Object.assign({}, base, { calc: 'بالعدد', unit: 'كيلو', qty_plan: 3 }));
  const c2 = codeOf(r2);
  // UJ-UNIT-01 (قرار main ١ يناير ٢٠٢٧ — اختيار «أ»): «كيلو» وحدة معروفة ومش متوافقة مع «بالعدد» ⇒
  //   رفض صريح بالوحدات المسموحة، مش تصحيح صامت لـ«عربية».
  H.ok('٢) «كيلو» مع «بالعدد» ⇒ ٤٠٠ (وحدة معروفة مش متوافقة)', r2.status === 400, r2.status + ' · ' + String(r2.body).slice(0, 220));
  H.ok('٢) الرسالة بتقول الوحدات المسموحة', /المسموح|عربية/.test(String(r2.body)), String(r2.body).slice(0, 200));
  const u2 = c2 ? unitOf(c2) : null;
  H.ok('٢) مفيش طلب اتسجل بالوحدة الغلط', !u2, u2);

  // ٣) طريقة حساب تانية (إيجار يومي) → وحدة «عربية»
  const r3 = await post(Object.assign({}, base, { calc: 'إيجار يومي', unit: 'إيجار يومي', qty_plan: 5 }));
  const c3 = codeOf(r3);
  H.ok('٣) «إيجار يومي» في خانة الوحدة بتتقبل', r3.status === 200 || r3.status === 201, r3.status + ' · ' + String(r3.body).slice(0, 200));
  const u3 = c3 ? unitOf(c3) : null;
  H.ok('٣) الوحدة اتخزنت «عربية»', !!u3 && u3.unit === 'عربية', u3);

  // ٤) الحارس لسه شغال: قيمة غلط فعلًا بتترفض
  const r4 = await post(Object.assign({}, base, { calc: 'بالوزن (طن)', unit: 'شحنه' }));
  // الوحدة المش معروفة خالص («شحنه») تفضل على DEF-337: تحويل للوحدة الأساسية وسطر audit — مش ٤٠٠.
  H.ok('٤) قيمة مش معروفة خالص ⇒ DEF-337 (تتحول للوحدة الأساسية وبتتسجل)', r4.status === 200 || r4.status === 201, r4.status + ' · ' + String(r4.body).slice(0, 200));
  const u4 = codeOf(r4) ? unitOf(codeOf(r4)) : null;
  H.ok('٤) الوحدة اتخزنت «طن» (وحدة طريقة الحساب)', !!u4 && u4.unit === 'طن', u4);

  // ٥) calc نفسه لسه بيتحقق منه
  const r5 = await post(Object.assign({}, base, { calc: 'شحنه', unit: 'طن' }));
  H.ok('٥) طريقة حساب غلط → ٤٠٠ (calc ما اتفكّش)', r5.status === 400, r5.status + ' · ' + String(r5.body).slice(0, 200));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
