'use strict';
// KM-FACTOR-SETTINGS — معامل سعر الكيلومتر من الإعدادات + تسجيل التغيير في التدقيق
// قرار محمد ١ يناير ٢٠٢٧: settings.pricing.km_factor (افتراضي ١٫٠) · السعر = سعر كيلومتر النوع × المعامل · الأرضية بعد المعامل
// الكود: pricing.js clean() (km_factor + km_by_truck) · server.js (PUT /api/pricing + audit pricing_km_factor)
const path = require('node:path'); const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('kmfactor');
const D = H.D;
let pass = 0, fail = 0; const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const P = require(path.join(ROOT, 'pricing.js'));

(async () => {
  const u = H.user('km-admin', 'admin');
  const ck = H.sess(u);
  const base = P.defaults();
  const put = (patch) => H.call('PUT', '/api/pricing', { cookie: ck, body: Object.assign({}, base, patch) });

  // ١) المعامل بيتحفظ من الإعدادات
  const r1 = await put({ km_factor: 1.1, km_by_truck: { 'تريلا مسطح': 93, 'جامبو جاف': 38.6 } });
  ok(r1.status === 200, '١) حفظ معامل ١٫١ من شاشة التسعير', r1.status);
  const cfg = P.get();
  ok(cfg.km_factor === 1.1, '٢) المعامل اتخزن على الإعدادات', cfg.km_factor);
  ok(cfg.km_by_truck && cfg.km_by_truck['تريلا مسطح'] === 93, '٣) سعر كيلومتر النوع اتخزن', cfg.km_by_truck);

  // ٢) التسعير بيقرا من الإعدادات (من غير rates/factor صريحين)
  const a = P.kmBasis({ km: 300, truck_type: 'تريلا مسطح' });
  ok(a.eff_rate === 102.3 && a.total === 30690, '٤) ٣٠٠ كم تريلا مسطح بمعامل ١٫١ ⇒ ١٠٢٫٣ ج/كم و٣٠٬٦٩٠', { r: a.eff_rate, t: a.total });
  const b = P.kmBasis({ km: 300, truck_type: 'جامبو جاف' });
  ok(b.total === 12738, '٥) جامبو جاف بمعامل ١٫١ ⇒ ٤٢٫٤٦ × ٣٠٠ = ١٢٬٧٣٨', b.total);

  // ٣) التغيير متسجل في التدقيق بسبب قبل/بعد
  const au = D.db.prepare("SELECT * FROM audit WHERE action='pricing_km_factor' ORDER BY id DESC LIMIT 1").get() || {};
  ok(!!au.id, '٦) تغيير المعامل اتسجل في التدقيق', au.id || null);
  ok(/1\.1/.test(String(au.detail || '')), '٧) السجل فيه القيمة الجديدة', String(au.detail || '').slice(0, 120));

  // ٤) رجوع المعامل لـ١٠٠٪ بيرجّع السعر زي ما كان
  const r2 = await put({ km_factor: 1, km_by_truck: { 'تريلا مسطح': 93, 'جامبو جاف': 38.6 } });
  ok(r2.status === 200, '٨) حفظ معامل ١', r2.status);
  const c = P.kmBasis({ km: 300, truck_type: 'تريلا مسطح' });
  ok(c.eff_rate === 93 && c.total === 27900, '٩) معامل ١ ⇒ ٩٣ ج/كم و٢٧٬٩٠٠', { r: c.eff_rate, t: c.total });
  const au2 = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='pricing_km_factor'").get() || {};
  ok(+au2.n >= 2, '١٠) كل تغيير له سطر تدقيق', au2.n);

  // ٥) الأرضية بعد المعامل
  const d = P.kmBasis({ km: 50, truck_type: 'جامبو جاف' });
  ok(d.raw === 1930 && d.total === 2700 && d.floored, '١١) ٥٠ كم جامبو ⇒ ١٬٩٣٠ خام ⇒ الأرضية ٢٬٧٠٠', { raw: d.raw, t: d.total });

  // ٦) قيمة معامل غير منطقية بتترفض
  const bad1 = await put({ km_factor: 50 });
  ok(bad1.status === 400, '١٢) معامل ٥٠ مرفوض (الحد ١٠)', bad1.status);
  const stillOne = P.get().km_factor;
  ok(stillOne === 1, '١٣) والرفض ماغيّرش القيمة المحفوظة', stillOne);

  console.log('RESULT KM-FACTOR-SETTINGS pass=' + pass + ' fail=' + fail);
  try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('THROW ' + (e && e.stack || e)); process.exit(1); });
