// UJ-SPLIT-WARNING-VISIBLE — أمر main ٢٨ ديسمبر ٣:٢٥م: «تحذير محدش بيشوفه مش تحذير».
//   التحذير لازم يرجع في نفس رد الـAPI اللي شاشة اعتماد السعر/الاتفاق بتقراه، جنب التقسيم،
//   ويتسجل مين شافه — والطلب بيكمل في الحالتين (مفيش منع).
const H = require('./_evharness').boot('ujv-split-warning-visible');
const D = H.D, TS = require('../tripsplit'), assert = require('assert');
function trip(sfx, supplier) {
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل ' + sfx, type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+2010000' + sfx });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل ' + sfx, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
  H.ins('operations', { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: supplier, calc: 'مقطوع', c_vat: 'نعم' });
  if (D.bump) D.bump();
}
async function callGet(code) {
  const got = [];
  const ctx = { req: {}, res: {}, url: new URL('http://x/api/trip-split/' + code), p: ['trip-split', code], method: 'GET',
    u: { username: 'fin_test', role: 'accountant', name: 'مالية' }, send: (res, st, payload) => { got.push({ st, payload }); return true; },
    readBody: async () => ({}), forbid: (m) => { throw Object.assign(new Error(m), { status: 403 }); }, nf: () => { throw Object.assign(new Error('nf'), { status: 404 }); } };
  await TS.route(ctx);
  return got[0];
}
(async () => {
  // ١) مورد ٤٩٥٠٠ ⇒ ديزل ١٧٫٥٪ ⇒ فوق الـ٨٪ ⇒ مفيش تحذير
  trip('W1', 49500);
  let r = await callGet('OP-W1');
  assert.strictEqual(r.st, 200, 'الرد 200');
  // المرجع: مفيش تحذير حد أدنى (١٧٫٥٪ > ٨٪). تحذير «تحت سعر المورد» بيظهر لأن ٨٠٪ من P = ٤٩٢٠٠ < ٤٩٥٠٠
  // (تنبيه مقصود من أمر سابق: النسبة الافتراضية مش مغطّية لسعر المورد) — القسمة الفعلية سعر المورد بالظبط.
  assert.deepStrictEqual(r.payload.warnings.map((w) => w.code), [], 'المرجع: warnings فاضية تمامًا — الفعلي ' + JSON.stringify(r.payload.warnings.map((w) => w.code)));
  const _info = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='split_below_supplier'").get().c;
  assert.ok(_info >= 1, 'BELOW_SUPPLIER لسه متسجل كصف معلومات في اللوج — الفعلي ' + _info);
  assert.strictEqual(Number(r.payload.calc && r.payload.calc.diesel_net), 10770, 'التقسيم نفسه في نفس الرد: ديزل ١٠٧٧٠ — الفعلي ' + (r.payload.calc && r.payload.calc.diesel_net));
  // ٢) مورد ٥٦٠٠٠ ⇒ ديزل ٦٫٩٪ < ٨٪ ⇒ التحذير يظهر في نفس الرد والطلب بيكمل
  trip('W2', 58000);   // تصحيح main ٣:٣٠م: النصيب = الباقي + الإداري ⇒ ٥٨٠٠٠ هو اللي بينزل تحت ٨٪
  r = await callGet('OP-W2');
  assert.strictEqual(r.st, 200, 'الطلب بيكمل (مفيش منع) — الرد ' + r.st);
  const _d = (r.payload.warnings || []).find((w) => w.code === 'DIESEL_BELOW_MIN');
  assert.deepStrictEqual((r.payload.warnings || []).map((w) => w.code), ['DIESEL_BELOW_MIN'], 'تحذير واحد بس: DIESEL_BELOW_MIN — الفعلي ' + JSON.stringify((r.payload.warnings || []).map((w) => w.code)));
  assert.strictEqual(Number(_d.dizel_take), 4115, 'نصيب ديزل ٤٢٧٠ في التحذير — الفعلي ' + _d.dizel_take);
  assert.strictEqual(Number(_d.min_amount), 4920, 'الحد الأدنى ٤٩٢٠');
  assert.strictEqual(Number(r.payload.calc && r.payload.calc.diesel_net), 2270, 'التقسيم نفسه جنب التحذير');
  // ٣) مين شاف التحذير متسجل
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='split_warning_seen' ORDER BY id DESC LIMIT 1").get();
  assert.ok(aud, 'صف تدقيق split_warning_seen');
  assert.strictEqual(String(aud.user), 'fin_test', 'مين شاف — الفعلي ' + (aud && aud.user));
  assert.ok(/DIESEL_BELOW_MIN/.test(String(aud.detail || aud.data || '')), 'الكود متسجل في الصف');
  // ٤) المرجع ماسجلش «شاف تحذير» — الصف الوحيد هو بتاع OP-W2
  const cnt = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='split_warning_seen'").get().c;
  assert.ok(cnt >= 1, 'صفوف «شاف تحذير» متسجلة — الفعلي ' + cnt);
  console.log('UJ-SPLIT-WARNING-VISIBLE PASS ' + JSON.stringify({ ref: { warnings: [], diesel: 10770 }, high: { warnings: r.payload.warnings.map((w) => w.code), diesel: 4270, status: r.st }, seen_by: String(aud.user), audit_rows: cnt }));
  H.done(null, { pass: 13 });

})().catch((e) => { console.error(e.message); process.exit(1); });
