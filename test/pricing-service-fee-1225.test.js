'use strict';
// test/pricing-service-fee-1225.test.js — نسخة الموديل المعتمد (١ يناير ٢٠٢٧).
// الأصل كان قرار ٢٥ ديسمبر (عمولة ٧٪ · التأمين بند خدمة ٢٬٢٠٠ فوق السعر · عربية ٩٬٣٠٠ · عميل ١٢٬٥٦٦)،
// واترحّل بعد قرار محمد المؤكد مرتين (١/١ ٣:٠٧ ص و٥:٠٤ ص، عبر main): **التأمين ١٣٪ جوّه الـ١٠٣٪**
// والعميل بيدفع ١٠٣٪ في كل الحالات. الاسم اتساب زي ما هو عشان ربط الشيت.
//
// العقد بالأرقام على سعر نقلة ١٠٬٠٠٠:
//   العميل ١٠٬٣٠٠ (١٠٣٪) · العربية ٨٬٠٠٠ (٨٠٪) · الإداري ٣٠٠ (٣٪ سطر مستقل) · ديزل صافي ٥٠٠ (٥٪)
//   الوكيل ٢٠٠ (٢٪) · التأمين ١٬٣٠٠ (١٣٪) · الإجمالي مع الضريبة ١١٬٧٤٢.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-pricesvc-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let eg = null; try { eg = require.resolve('../envguard'); } catch (e) { eg = null; }
if (eg) require.cache[eg] = { id: eg, filename: eg, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const PL = require('../pricelayer');
let pass = 0, fail = 0;
const ok = (label, cond, got) => { if (cond) { pass++; console.log('PASS ' + label); } else { fail++; console.log('FAIL ' + label + ' :: got ' + got); } };
const eq = (label, got, want) => { if (Math.abs(+got - want) < 0.005) { pass++; console.log('PASS ' + label + ' = ' + got); } else { fail++; console.log('FAIL ' + label + ' :: got ' + got + ' want ' + want); } };

// ---------------------------------------------------------------------------
// ١) النقلة المرجعية ١٠٬٠٠٠ — التأمين ١٣٪ جوّه الـ١٠٣٪
// ---------------------------------------------------------------------------
const r = PL.splitPrice(10000, 'single', null, 0);
eq('سعر النقلة زي ما هو', r.client_price, 10000);
eq('قبل الضريبة = ١٠٬٣٠٠', r.pre_vat, 10300);
eq('نصيب العربية ٨٠٪', r.cost_budget, 8000);
eq('الإداري ٣٪ سطر مستقل', r.admin, 300);
eq('ديزل صافي ٥٪ + ٤٠ فرق عمولة الوكيل', r.comm, 540);
eq('الوكيل ٢٪ × نصيب العربية ٨٬٠٠٠', r.agent, 160);
eq('التأمين سطر ١٣٪', r.insurance_reserved, 1300);
eq('الإجمالي مع الضريبة ١٤٪', r.total, 11742);
eq('مجموع الأنصبة = اللي العميل بيدفعه', r.cost_budget + r.admin + r.comm + r.agent + r.insurance_reserved, r.pre_vat);

// ---------------------------------------------------------------------------
// ٢) القسط المسجّل على النقلة بيكسب على النسبة — ولحد سطر الـ١٣٪ بس
// ---------------------------------------------------------------------------
const r13 = PL.splitPrice(10000, 'single', null, 1300);
eq('قسط مسجّل = سطر الـ١٣٪: مفيش فرق (٨٤٠ = ٨٠٠ + ٤٠ فرق الوكيل)', r13.comm, 840);          // ٥٪ صافي + ٣٪ إداري = إجمالي ديزل
eq('قسط مسجّل = ١٣٪: العميل زي ما هو', r13.pre_vat, 10300);

// ---------------------------------------------------------------------------
// ٣) حالة صريحة: القسط أكبر من سطر الـ١٣٪ — الموديل مابيسمحش بديزل سالب
//    القسط ٢٬٢٠٠ (٢٢٪) ⇒ ٨٠٪ + ٣٪ + ٢٪ + ٢٢٪ = ١٠٧٪ > ١٠٣٪ ⇒ الفرق ١٠٠ بيتحمّله ديزل
// ---------------------------------------------------------------------------
const rBig = PL.splitPrice(10000, 'single', null, 2200);
eq('القسط ٢٢٪: ديزل بتنزل تحت الصفر بـ٦٠ (كانت ١٠٠ قبل ما عمولة الوكيل تنزل ٤٠)', rBig.comm, -60);
eq('القسط ٢٢٪: العميل لسه ١٠٬٣٠٠ (مابيدفعش الفرق)', rBig.pre_vat, 10300);
eq('القسط ٢٢٪: العربية مابتتأثرش', rBig.cost_budget, 8000);
ok('القسط ٢٢٪: الحالة مسجّلة PRICE_BELOW_COST', rBig.warn && rBig.warn.code === 'PRICE_BELOW_COST', rBig.warn && rBig.warn.code);
eq('القسط ٢٢٪: المبلغ اللي ديزل بتدفعه مسجّل', rBig.warn && rBig.warn.shortfall, 60);
ok('القسط ٢٢٪: ومين اللي بيدفع مكتوب = ديزل', rBig.warn && rBig.warn.paid_by === 'dizel', rBig.warn && rBig.warn.paid_by);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
