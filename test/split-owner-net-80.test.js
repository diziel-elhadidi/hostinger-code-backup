'use strict';
// ============================================================================
// test/split-owner-net-80.test.js — توزيع الفلوس: مالك ٨٠٪ · تأمين ١٣٪ · وكيل ٢٪ · إداري ٣٪ · ديزل الباقي
//   الغرض: إثبات إن مفيش جنيه ضايع ولا مكرر في التوزيع (قرار محمد ٣١ ديسمبر: ٢٠٪ = ٧٪ عمولة + ١٣٪ تأمين).
//   الفحص على المحرك الحقيقي (pricelayer.splitPrice) بنفس شكل نداء الإنتاج (بدون سعر مورد صريح).
//   التشغيل: node test/split-owner-net-80.test.js
// ============================================================================
const H = require('./_evharness').boot('ownernet' + Date.now());
const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

// ١) سيناريو محمد: عميل ١٠٬٠٠٠ — المالك ٨٠٪ · تأمين ١٣٪ · وكيل ٢٪ · إداري ٣٪ · ديزل الباقي
const s1 = PL.splitPrice(10000, 'single', null, 0, {});
ok(s1.ok === true, '٠) المحرك رجّع توزيع صالح', JSON.stringify(s1).slice(0, 120));
ok(r2(s1.cost_budget) === 8000, '١) المالك = ٨٠٠٠ (٨٠٪ من سعر العميل)', s1.cost_budget);
ok(r2(s1.insurance_reserved) === 1300, '٢) تأمين محجوز = ١٣٠٠ (١٣٪)', s1.insurance_reserved);
ok(r2(s1.agent) === 200, '٣) وكيل = ٢٠٠ (٢٪)', s1.agent);
ok(r2(s1.admin) === 300, '٤) إداري = ٣٠٠ (٣٪ من سعر العميل)', s1.admin);
ok(r2(s1.dizel_take) === 800, '٥) نصيب ديزل = ٨٠٠', s1.dizel_take);

// ٢) مجموع التوزيع = العميل + الإداري بالحرف (مفيش جنيه ضايع ولا مكرر)
const sum1 = r2(r2(s1.cost_budget) + r2(s1.insurance_reserved) + r2(s1.agent) + r2(s1.dizel_take));
ok(sum1 === r2(s1.invoice), '٦) مجموع التوزيع = العميل + الإداري (invoice)', sum1 + ' vs ' + s1.invoice);
ok(r2(s1.invoice) === r2(r2(s1.price) + r2(s1.admin)), '٧) الفاتورة = سعر العميل + الإداري', s1.invoice + ' vs ' + r2(s1.price + s1.admin));

// ٣) مع سعر مورد صريح (٩٠٠٠) — نفس ثبات المجموع
const s2 = PL.splitPrice(10000, 'single', 9000, 0, {});
ok(r2(s2.cost_budget) === 7200, '٨) مورد ٩٠٠٠: المالك = ٧٢٠٠ (٨٠٪ من سعر المورد — مفيش pass-through)', s2.cost_budget);
ok(r2(s2.insurance_reserved) === 1170, '٩) مورد ٩٠٠٠: تأمين محجوز = ١١٧٠ (١٣٪ من المورد)', s2.insurance_reserved);
ok(r2(s2.agent) === 180, '١٠) مورد ٩٠٠٠: وكيل = ١٨٠ (٢٪ من المورد)', s2.agent);
ok(r2(s2.admin) === 300, '١١) مورد ٩٠٠٠: إداري = ٣٠٠ (٣٪ فوق سعر العميل)', s2.admin);
ok(r2(s2.dizel_take) === 1750, '١٢) مورد ٩٠٠٠: نصيب ديزل = ١٧٥٠ (الباقي — منهم ٣٠٠ الإداري)', s2.dizel_take);
const sum2 = r2(r2(s2.cost_budget) + r2(s2.insurance_reserved) + r2(s2.agent) + r2(s2.dizel_take));
ok(sum2 === r2(s2.invoice), '١٣) مورد ٩٠٠٠: مجموع التوزيع = الفاتورة بالحرف (١٠٣٠٠)', sum2 + ' vs ' + s2.invoice);

// ٤) سعر أكبر: النسب ثابتة
const s3 = PL.splitPrice(20000, 'single', null, 0, {});
ok(r2(s3.cost_budget) === 16000 && r2(s3.insurance_reserved) === 2600 && r2(s3.agent) === 400 && r2(s3.admin) === 600 && r2(s3.dizel_take) === 1600, '١٤) النسب ثابتة على ٢٠٬٠٠٠', JSON.stringify({ o: s3.cost_budget, i: s3.insurance_reserved, a: s3.agent, ad: s3.admin, d: s3.dizel_take }));
ok(r2(r2(s3.cost_budget) + r2(s3.insurance_reserved) + r2(s3.agent) + r2(s3.dizel_take)) === r2(s3.invoice), '١٥) المجموع = الفاتورة على ٢٠٬٠٠٠', r2(s3.cost_budget + s3.insurance_reserved + s3.agent + s3.dizel_take) + ' vs ' + s3.invoice);

console.log('\nSPLIT-OWNER-NET-80: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
