'use strict';
// ============================================================================
// test/p543-pricing-v2.test.js — بند ٥٤٣: معادلة التسعير v2
//   ٥ شرائح كيلومتر (٠–٧٠ × ٤ · ٧٠–١٢٠ × ٣٫٥ · ١٢٠–٢٠٠ × ٢ · ٢٠٠–٣٠٠ × ١٫٥ · فوق ٣٠٠ × ١)
//   + وعر +١٥٪ على كيلومتراته بس + معاملات نوع العربية + تقريب لأقرب ٥٠٠
//   node test/p543-pricing-v2.test.js
// بيشتغل على قاعدة مؤقتة في البيت — مش على تيست ولا برود.
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');

// الحساب الرياضي مش محتاج قاعدة: بنحقن بديل لـdb.js قبل تحميل pricing عشان الاختبار يشتغل في أي مكان
// (db.js نفسه بيحرس على بيئة domains/ — الاختبار ده مش بيلمس تيست ولا برود).
const DIR = require('./_drill').mk('.p543-');   // 2026-12-19 (أمر main): tmpdir مش الـhome — الأطلال كانت بتتكوم
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const settings = { lists: { truck_types: ['تريلا', 'تريلا قلاب', 'جامبو'] } };
stub('../db', {
  DATA_DIR: DIR, now: () => new Date().toISOString(), audit: () => {}, getRow: () => null, bump: () => {},
  getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }) },
});
let PR;
try { PR = require('../pricing'); }
catch (e) { console.log('✗ تحميل pricing فشل: ' + (e && e.message)); process.exit(1); }

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.51, label, `متوقع ${want} · طلع ${got}`);
const bad = (m) => { throw new Error(String(m)); };

// إعداد نظيف: الشرائح والوعر والتقريب من الافتراضي، وأي حاجة تانية مقفولة عشان الحساب يبان
const cfg = Object.assign(PR.defaults(), {
  fuel: { on: false }, weight_floor: { on: false }, min_price: 0, min_km: 0, spread: 0,
  round_to: 500, rough: { on: true, pct: 15 },
});
const q = (input) => PR.quote(cfg, input, bad);

// ---------- ١) الجدول الخمسة ----------
ok(cfg.tiers.length === 5, 'الافتراضي ٥ شرائح كيلومتر', 'عدد الشرائح: ' + cfg.tiers.length);
ok(cfg.tiers.map(t => t.upto).join(',') === '70,120,200,300,', 'حدود الشرائح ٧٠ · ١٢٠ · ٢٠٠ · ٣٠٠ · مفتوحة', JSON.stringify(cfg.tiers.map(t => t.upto)));
ok(cfg.tiers.map(t => t.rate).join(',') === '4,3.5,2,1.5,1', 'أسعار الشرائح ٤ · ٣٫٥ · ٢ · ١٫٥ · ١', JSON.stringify(cfg.tiers.map(t => t.rate)));

// ---------- ٢) حساب الشرائح ----------
// ١٠٠ كم × ٣٠ طن: (٧٠×٤ = ٢٨٠) + (٣٠×٣٫٥ = ١٠٥) = ٣٨٥ جنيه/طن × ٣٠ = ١١٬٥٥٠ → لأقرب ٥٠٠ = ١١٬٥٠٠
const a = q({ km: 100, tons: 30 });
eq(a.exact_price, 11550, '١٠٠ كم: السعر قبل التقريب ١١٬٥٥٠');
eq(a.price, 11500, '١٠٠ كم: السعر بعد التقريب لأقرب ٥٠٠ = ١١٬٥٠٠');
eq(a.per_ton, 383.33, '١٠٠ كم: سعر الطن بعد التقريب');
ok(a.slabs.length === 2, '١٠٠ كم: شريحتين محسوبين', 'طلع ' + a.slabs.length);

// ٤٠٠ كم × ٣٠ طن: ٢٨٠ + (٥٠×٣٫٥=١٧٥) + (٨٠×٢=١٦٠) + (١٠٠×١٫٥=١٥٠) + (١٠٠×١=١٠٠) = ٨٦٥/طن × ٣٠ = ٢٥٬٩٥٠ → ٢٦٬٠٠٠
const b = q({ km: 400, tons: 30 });
eq(b.exact_price, 25950, '٤٠٠ كم: السعر قبل التقريب ٢٥٬٩٥٠');
eq(b.price, 26000, '٤٠٠ كم: بعد التقريب ٢٦٬٠٠٠');
ok(b.slabs.length === 5, '٤٠٠ كم: الخمس شرائح كلهم اشتغلوا', 'طلع ' + b.slabs.length);

// ---------- ٣) الوعر على كيلومتراته بس ----------
// ٢٠ كم وعر من ١٠٠: ٣٨٥ × ١٥٪ × (٢٠÷١٠٠) = ١١٫٥٥ جنيه/طن → ١١٬٨٩٦٫٥ → ١٢٬٠٠٠
const c = q({ km: 100, tons: 30, rough_km: 20 });
eq(c.rough.amount_per_ton, 11.55, '٢٠ كم وعر: الزيادة ١١٫٥٥ جنيه/طن (على كيلومتراتها بس)');
eq(c.price, 12000, '٢٠ كم وعر: السعر بعد التقريب ١٢٬٠٠٠');
ok(!a.rough, 'من غير rough_km: مفيش أي زيادة وعر');
// الزيادة مش على السعر كله: لو كانت ١٥٪ على السعر كله كان يبقى ١٣٬٢٨٣ — لازم تفضل أقل من كده بكتير
ok(c.price < a.price * 1.15, 'الزيادة أقل من ١٥٪ على السعر كله', 'السعر ' + c.price + ' مقابل ١٥٪ على الكل = ' + Math.round(a.price * 1.15));

// ٤٠ كم وعر من ٤٠٠: ٨٦٥ × ١٥٪ × (٤٠÷٤٠٠) = ١٢٫٩٧٥/طن → ٢٦٬٣٣٩٫٢٥ → ٢٦٬٥٠٠
const d = q({ km: 400, tons: 30, rough_km: 40 });
eq(d.rough.amount_per_ton, 12.98, '٤٠ كم وعر من ٤٠٠: الزيادة ١٢٫٩٨ جنيه/طن');
eq(d.price, 26500, '٤٠ كم وعر من ٤٠٠: السعر ٢٦٬٥٠٠');

// الوعر أكتر من المسافة نفسها بيتحدد بالمسافة (مش بيعديها)
const e = q({ km: 400, tons: 30, rough_km: 900 });
eq(e.rough.km, 400, 'rough_km أكبر من المسافة: بيتحدد بالمسافة');
eq(e.price, 30000, 'كل الطريق وعر: ٨٦٥ × ١٫١٥ = ٩٩٤٫٧٥/طن → ٢٩٬٨٤٢٫٥ → ٣٠٬٠٠٠');

// الوعر مقفول من الإعدادات = مفيش زيادة
const cfgOff = Object.assign({}, cfg, { rough: { on: false, pct: 15 } });
const f = PR.quote(cfgOff, { km: 100, tons: 30, rough_km: 20 }, bad);
eq(f.price, 11500, 'الوعر مقفول من الإعدادات: السعر زي الأساسي');

// ---------- ٤) التقريب ----------
ok(PR.ROUND_STEPS.includes(500), '٥٠٠ موجودة في خطوات التقريب');
eq(PR.roundMoney(11550), 11500, 'roundMoney(١١٬٥٥٠) = ١١٬٥٠٠');
eq(PR.roundMoney(11750), 12000, 'roundMoney(١١٬٧٥٠) = ١٢٬٠٠٠');
eq(PR.roundMoney(11750, 0), 11750, 'roundMoney بـ٠ = من غير تقريب');
eq(PR.roundMoney(11750, 1000), 12000, 'roundMoney لأقرب ١٠٠٠ = ١٢٬٠٠٠');
eq(cfg.round_to, 500, 'التقريب الافتراضي ٥٠٠ جنيه');

// ---------- ٥) معاملات نوع العربية ----------
const tk = (cfg.factors || []).find(x => x.id === 'truck');
ok(!!tk && tk.options.length > 0, 'قايمة أنواع العربية موجودة في المعاملات');
const tip = (tk.options || []).find(o => /قلاب/.test(String(o.label)));
if (tip) { eq(tip.mult, 1, 'القلاب: معامله ١ لحد قرار محمد'); ok(tip.pending === true, 'القلاب معلّم إنه محتاج قرار'); }
else ok((tk.options || []).every(o => typeof o.mult === 'number'), 'مفيش نوع «قلاب» — وكل الأنواع الموجودة ليها معامل رقمي');
// معامل نوع مختلف بيتطبق فعلًا (×١٫٢ على السعر)
const cfgMul = JSON.parse(JSON.stringify(cfg));
cfgMul.factors.find(x => x.id === 'truck').options[0].mult = 1.2;
const g = PR.quote(cfgMul, { km: 100, tons: 30 }, bad);
eq(g.price, 14000, 'معامل نوع العربية ×١٫٢: ١١٬٥٥٠ × ١٫٢ = ١٣٬٨٦٠ → ١٤٬٠٠٠');

// ---------- ٦) التحقق من الإعدادات ----------
let threw = false; try { PR.clean(Object.assign({}, cfg, { round_to: 750 }), bad); } catch (err) { threw = true; }
ok(threw, 'تقريب ٧٥٠ مرفوض (مش من الخطوات)');
const cl = PR.clean(Object.assign({}, cfg, { rough: { on: true, pct: 25 } }), bad);
eq(cl.rough.pct, 25, 'clean بيحفظ نسبة الوعر');
eq(cl.round_to, 500, 'clean بيحفظ التقريب ٥٠٠');

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (err) {}
console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
