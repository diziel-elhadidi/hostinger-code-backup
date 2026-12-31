'use strict';
// ============================================================================
// INSURANCE-PREMIUM-WINS-1228 — القسط المكتوب على النقلة يكسب، وإلا ١٣٪ × P.
//   مصدر القرار: محمد عبر main ١٠:١٥م: «لو النقلة عليها قسط تأمين مسجل برقم → ده اللي يتحسب، مش
//   ١٣٪ × P · لو مفيش قسط مسجل → ١٣٪ × P · في الحالتين التأمين يتخصم من حساب العربية وميتضافش
//   كبند على فاتورة العميل».
//   node test/insurance-premium-wins-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('inswins');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'INSURANCE-PREMIUM-WINS: ' + l, x);
// ٣١ ديسمبر ٢٠٢٦: الاحتياطي بقى متقيّد بمفتاح التأمين (insurance_premium). التيست ده بيقيس
// «القسط المكتوب يكسب على النسبة»، فالمفتاح لازم يكون مفتوح — وإلا مفيش احتياطي أصلاً.
try { require('../db').setSetting('insurance_premium', 'on'); } catch (e) { console.log('WARN switch: ' + e.message); }
const PL = require('../pricelayer');
const TS = require('../tripsplit');

const P = 50000;
const r2 = (x) => Math.round((+x) * 100) / 100;
const zeroOf = (r) => r2(r2(r.owner_net) + r2(r.insurance_reserved) + r2(r.dizel_take) + r2(r.agent));

// ١) مفيش قسط مسجّل ⇒ ١٣٪ × P
const noPrem = PL.splitPrice(P, 'single', null, 0);
H.ok(Number(noPrem.insurance_reserved) === 6500, 'مفيش قسط مسجّل ⇒ التأمين ١٣٪ × ٥٠٬٠٠٠ = ٦٬٥٠٠', noPrem.insurance_reserved);
H.ok(Number(noPrem.owner_net) === 40000, 'وصافي العربية ٤٠٬٠٠٠ (٤٦٬٥٠٠ − ٦٬٥٠٠)', noPrem.owner_net);
H.ok(Number(noPrem.invoice) === 51500, 'وسعر العميل ٥١٬٥٠٠', noPrem.invoice);

// ٢) قسط مسجّل ٢٬٠٠٠ ⇒ القسط يكسب
const withPrem = PL.splitPrice(P, 'single', null, 2000);
H.ok(Number(withPrem.insurance_reserved) === 2000, 'قسط مسجّل ٢٬٠٠٠ ⇒ التأمين ٢٬٠٠٠ (مش ٦٬٥٠٠)', withPrem.insurance_reserved);
H.ok(Number(withPrem.owner_net) === Number(noPrem.owner_net), 'وصافي العربية ما بيتغيّرش بالقسط (القسط على ديزل — قرار ٢٨ ديسمبر)', { with: withPrem.owner_net, without: noPrem.owner_net });
H.ok(Number(withPrem.invoice) === 51500, 'وسعر العميل ٥١٬٥٠٠ — القسط مايتضافش كبند على العميل', withPrem.invoice);

// ٣) سعر العميل والإداري وصافي ديزل والوكيل: مش بيتغيّروا بسبب القسط
H.ok(Number(withPrem.invoice) === Number(noPrem.invoice), 'سعر العميل زي ما هو في الحالتين', { with: withPrem.invoice, without: noPrem.invoice });
H.ok(Number(withPrem.admin) === Number(noPrem.admin), 'الإداري زي ما هو (١٬٥٠٠)', { with: withPrem.admin, without: noPrem.admin });
H.ok(Number(withPrem.dizel_take) - Number(noPrem.dizel_take) === Number(noPrem.insurance_reserved) - Number(withPrem.insurance_reserved), 'القسط بيتحمل على ديزل بالفرق بين النسبتين', { with: withPrem.dizel_take, without: noPrem.dizel_take });
H.ok(Number(withPrem.agent) === Number(noPrem.agent), 'الوكيل زي ما هو (١٬٠٠٠)', { with: withPrem.agent, without: noPrem.agent });
H.ok(Number(withPrem.owner_net) - Number(noPrem.owner_net) === 0, 'الفرق مبيوصلش لحساب العربية (٠ = ٦٬٥٠٠ − ٢٬٠٠٠ مش على المالك)', Number(withPrem.owner_net) - Number(noPrem.owner_net));

// ٤) الصفر-سوم في الحالتين
H.ok(zeroOf(noPrem) === Number(noPrem.invoice), 'صفر-سوم بلا قسط: الأنصبة = الفاتورة', { zero: zeroOf(noPrem), invoice: noPrem.invoice });
H.ok(zeroOf(withPrem) === Number(withPrem.invoice), 'صفر-سوم بقسط: الأنصبة = الفاتورة', { zero: zeroOf(withPrem), invoice: withPrem.invoice });

// ٥) نفس القاعدة على فرع سعر المورد المسجّل
const supNo = PL.splitPrice(P, 'single', 49500, 0);
const supWith = PL.splitPrice(P, 'single', 49500, 2000);
H.ok(Number(supNo.insurance_reserved) === 6435, 'فرع المورد: بلا قسط ⇒ ١٣٪ × ٤٩٬٥٠٠ = ٦٬٤٣٥', supNo.insurance_reserved);
H.ok(Number(supWith.insurance_reserved) === 2000, 'فرع المورد: قسط مسجّل ٢٬٠٠٠ ⇒ ٢٬٠٠٠', supWith.insurance_reserved);
H.ok(Number(supWith.invoice) === Number(supNo.invoice), 'فرع المورد: سعر العميل مااتغيّرش', { with: supWith.invoice, without: supNo.invoice });
H.ok(Number(supWith.cost_budget) === Number(supNo.cost_budget), 'فرع المورد: نصيب العربية ما بيتغيّرش بالقسط', { with: supWith.cost_budget, without: supNo.cost_budget });

// ٦) من شاشة التقسيم (tripsplit) نفس الأرقام — مصدر واحد
const t = TS.calc(P, null, 2000, null, null);
// ٣١ ديسمبر ٢٠٢٦: المسارين بقوا محرك واحد (moneyrule) — المقارنة على القسط وسعر العميل والقفل،
// ونصيب العربية بقى السعر ÷ (١+markup) بدل نسبة ٨٠٪ القديمة (MONEY-ONE-MODEL هو اللي بيحرس ده).
H.ok(Number(t.insurance_reserved) === 2000 && Number(t.client_account) === Number(withPrem.invoice) && t.check === true, 'tripsplit بيدي نفس الأرقام (قسط ٢٬٠٠٠)', { ins: t.insurance_reserved, client: t.client_account, check: t.check });
H.ok(t.check === true, 'وقفل التقسيم true', t.check);

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
