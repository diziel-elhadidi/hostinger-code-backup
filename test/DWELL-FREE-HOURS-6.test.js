'use strict';
// ============================================================================
// test/DWELL-FREE-HOURS-6.test.js (٣١ ديسمبر ٢٠٢٦)
//   قرار محمد: **٦ ساعات سماح** قبل ما العطلة تبدأ تتحسب (الكود كان بيحسب صفر).
//   الرقم من الإعدادات ومصدر واحد: settings.det_free_hours_load — بيقراه
//   meta.detHourly (حساب العطلة بالساعات) وdwell.cfg (بنود العطلة).
//   node test/DWELL-FREE-HOURS-6.test.js
// ============================================================================
const H = require('./_evharness').boot('dwell-free6');
const D = require('../db');
const M = require('../meta');
const DW = require('../dwell');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

(async () => {
  // ١) الافتراضي ٦ ساعات
  const c0 = M.detHourly({});
  ok(c0.free_hours === 6, '١) الافتراضي ٦ ساعات سماح', c0.free_hours);

  // ٢) ٥ ساعات عطلة ⇒ صفر مستحق
  const a5 = M.detHoursAmount(5, 'جامبو', c0);
  ok(r2(a5.amount) === 0, '٢) عطلة ٥ ساعات ⇒ صفر مستحق', a5.amount);

  // ٣) ٨ ساعات ⇒ ساعتين بس محسوبة (٨ − ٦)
  const a8 = M.detHoursAmount(8, 'جامبو', c0);
  const rate = c0.rate['جامبو'];
  const expect8 = Math.min(r2(2 * rate), c0.cap['جامبو']);
  ok(r2(a8.amount) === expect8, '٣) عطلة ٨ ساعات ⇒ ساعتين محسوبة = ' + expect8, a8.amount);
  ok(r2(a8.amount) > 0, '٣) والـ٨ ساعات مش صفر', a8.amount);

  // ٤) ٦ ساعات بالظبط ⇒ لسه صفر (السماح شامل)
  ok(r2(M.detHoursAmount(6, 'جامبو', c0).amount) === 0, '٤) ٦ ساعات بالظبط ⇒ صفر', M.detHoursAmount(6, 'جامبو', c0).amount);

  // ٥) الرقم من الإعدادات: ٢ ساعة سماح ⇒ ٥ ساعات بتحسب ٣
  try { D.setSetting('det_free_hours_load', 2); } catch (e) { console.log('WARN ' + e.message); }
  const c2 = M.detHourly(D.getSettings() || {});
  ok(c2.free_hours === 2, '٥) السماح بيتبع الإعداد (٢)', c2.free_hours);
  const a5b = M.detHoursAmount(5, 'جامبو', c2);
  const expect5b = r2((5 - 2) * rate);   // الشريحة الأولى بالسعر، الحد الأقصى على الشريحة التانية بس
  ok(r2(a5b.amount) === expect5b, '٥) ٥ ساعات بإعداد ٢ ⇒ ٣ ساعات محسوبة = ' + expect5b, a5b.amount);

  // ٦) نموذج البلوك (dwell.cfg) مالمسوش: قرار ٢٨ ديسمبر «مفيش بلوك مجاني» لسه شغال، وحارسه ١٦/٠.
  const dcfg = DW.cfg();
  ok(dcfg.free_load === 2 && dcfg.free_unload === 0, '٦) مصدر واحد: نموذج البلوك بيقرا نفس المفتاح (٢) والتفريغ لسه افتراضي صفر', dcfg.free_load + ' · ' + dcfg.free_unload);

  // ٧) من غير أي إعداد ⇒ الاتنين ٦ (الافتراضي في الكود، مش رقم في الحساب)
  ok(M.detHourly({}).free_hours === 6 && M.detHourly({}).free_hours === c0.free_hours, '٧) من غير إعداد: السماح ٦ في الحساب', M.detHourly({}).free_hours);
  try { D.setSetting('det_free_hours_load', ''); } catch (e) { }
  ok(DW.cfg().free_load === 0, '٧) ومفتاح فاضي ⇒ نموذج البلوك يرجع لصفر (قرار ٢٨ ديسمبر)', DW.cfg().free_load);

  console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
  H.done(fails ? 1 : 0, { pass: checks - fails });
})().catch((e) => { console.error('EXC', e && e.stack || e); H.done(1, { pass: 0 }); });
