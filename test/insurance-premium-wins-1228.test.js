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
const PL = require('../pricelayer');
const TS = require('../tripsplit');

const P = 50000;
const r2 = (x) => Math.round((+x) * 100) / 100;
const zeroOf = (r) => r2(r2(r.owner_net) + r2(r.insurance_reserved) + r2(r.dizel_take) + r2(r.agent));

// ١) مفيش قسط مسجّل ⇒ ١٣٪ × P
const noPrem = PL.splitPrice(P, 'single', 40000, 0);   // M-436: لازم سعر مالك — التيست بيفترض ٨٠٪
H.ok(Number(noPrem.insurance_reserved) === 6500, 'مفيش قسط مسجّل ⇒ التأمين ١٣٪ × ٥٠٬٠٠٠ = ٦٬٥٠٠', noPrem.insurance_reserved);
H.ok(Number(noPrem.owner_net) === 38620, 'وصافي العربية ٣٨٬٦٢٠ = T ٥٠٬٠٠٠ − ديزل ٤٬٠٨٠ − تأمين ٦٬٥٠٠ − وكيل ٨٠٠', noPrem.owner_net);
H.ok(Number(noPrem.invoice) === 50000, 'وسعر العميل = T = ٥٠٬٠٠٠ (الإداري جوّه)', noPrem.invoice);

// ٢) قسط مسجّل ٢٬٠٠٠ ⇒ القسط يكسب
const withPrem = PL.splitPrice(P, 'single', 40000, 2000);
H.ok(Number(withPrem.insurance_reserved) === 2000, 'قسط مسجّل ٢٬٠٠٠ ⇒ التأمين ٢٬٠٠٠ (مش ٦٬٥٠٠)', withPrem.insurance_reserved);
H.ok(Number(withPrem.owner_net) === 45120, 'وصافي العربية ٤٥٬١٢٠ = T − ديزل ٢٬٠٨٠ − قسط ٢٬٠٠٠ − وكيل ٨٠٠', withPrem.owner_net);
H.ok(Number(withPrem.invoice) === 50000, 'وسعر العميل T = ٥٠٬٠٠٠ — القسط مايتضافش كبند على العميل', withPrem.invoice);

// ٣) سعر العميل والإداري وصافي ديزل والوكيل: مش بيتغيّروا بسبب القسط
H.ok(Number(withPrem.invoice) === Number(noPrem.invoice), 'سعر العميل زي ما هو في الحالتين', { with: withPrem.invoice, without: noPrem.invoice });
H.ok(Number(withPrem.admin) === Number(noPrem.admin), 'الإداري زي ما هو (١٬٥٠٠)', { with: withPrem.admin, without: noPrem.admin });
H.ok(r2(Number(noPrem.dizel_take) - Number(withPrem.dizel_take)) === 2000, 'القسط الأرخص بيزوّد صافي ديزل ٢٬٠٠٠ (الفرق بين ٦٬٥٠٠ و٢٬٠٠٠ اللي ديزل كانت بتتحمّله)', { with: Number(withPrem.dizel_take), without: Number(noPrem.dizel_take) });
H.ok(Number(withPrem.agent) === Number(noPrem.agent) && Number(noPrem.agent) === 800, 'الوكيل زي ما هو (٨٠٠ = ٢٪ × ٤٠٬٠٠٠)', { with: withPrem.agent, without: noPrem.agent });
H.ok(Number(withPrem.owner_net) - Number(noPrem.owner_net) === 6500, 'نصيب العربية بيرتفع ٦٬٥٠٠ = ٤٬٥٠٠ فرق التأمين + ٢٬٠٠٠ اللي ديزل مادفعتهوش', Number(withPrem.owner_net) - Number(noPrem.owner_net));

// ٤) الصفر-سوم في الحالتين
H.ok(zeroOf(noPrem) === Number(noPrem.invoice), 'صفر-سوم بلا قسط: الأنصبة = الفاتورة', { zero: zeroOf(noPrem), invoice: noPrem.invoice });
H.ok(zeroOf(withPrem) === Number(withPrem.invoice), 'صفر-سوم بقسط: الأنصبة = الفاتورة', { zero: zeroOf(withPrem), invoice: withPrem.invoice });

// ٥) نفس القاعدة على فرع سعر المورد المسجّل
const supNo = PL.splitPrice(P, 'single', 49500, 0);
const supWith = PL.splitPrice(P, 'single', 49500, 2000);
H.ok(Number(supNo.insurance_reserved) === 8043.75, 'فرع المورد: بلا قسط ⇒ ١٣٪ × B ٦١٬٨٧٥ = ٨٬٠٤٣٫٧٥', supNo.insurance_reserved);
H.ok(Number(supWith.insurance_reserved) === 2000, 'فرع المورد: قسط مسجّل ٢٬٠٠٠ ⇒ ٢٬٠٠٠', supWith.insurance_reserved);
H.ok(Number(supWith.invoice) === Number(supNo.invoice), 'فرع المورد: سعر العميل مااتغيّرش', { with: supWith.invoice, without: supNo.invoice });
H.ok(Number(supWith.cost_budget) === 44911, 'فرع المورد: العربية = الباقي ٤٤٬٩١١ (T − ديزل ٢٬٠٩٩ − قسط ٢٬٠٠٠ − وكيل ٩٩٠)', supWith.cost_budget);

// ٦) من شاشة التقسيم (tripsplit) نفس الأرقام — مصدر واحد
// M-436: calc بقت بترفض من غير سعر مالك ⇒ splitOf بسعر مالك ٤٠٬٠٠٠ وبنسمّي نفس الحقول.
const _t0 = TS.splitOf({ code: 'T-IPW', client_price: P, supplier_price: 40000, ins_price: 2000 }, TS.resolve('T-IPW'));
const t = _t0 && _t0.ok ? { insurance_reserved: _t0.insurance_reserved, owner_net: _t0.cost_budget, client_account: _t0.invoice, check: Math.round((_t0.cost_budget + _t0.dizel_take + (+_t0.insurance_reserved || 0) + _t0.agent) * 100) / 100 === Math.round(_t0.invoice * 100) / 100 } : _t0;
H.ok(Number(t.insurance_reserved) === 2000 && Number(t.owner_net) === 45120 && Number(t.client_account) === 50000, 'tripsplit بيدي نفس الأرقام (قسط ٢٬٠٠٠ · مالك ٤٥٬١٢٠ · T ٥٠٬٠٠٠)', { ins: t.insurance_reserved, owner: t.owner_net, client: t.client_account });
H.ok(t.check === true, 'وقفل التقسيم true', t.check);

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
