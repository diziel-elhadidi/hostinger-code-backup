'use strict';
// test/money-model-identity-1231.test.js
// نموذج محمد ٣١ ديسمبر ٢٠٢٦ (رسالة 323719925): الهوية لازم تتحقق بالقرش.
//   ١٠٠٬٠٠٠ ⇒ العميل بيدفع ١٠٣٬٠٠٠ = مالك ٨٠٬٠٠٠ + وكيل ١٬٦٠٠ + ديزل ٨٬٤٠٠ + تأمين محجوز ١٣٬٠٠٠
//   (PRICELAYER-AGENT-BASE — **قرار محمد ١ يناير ٢٠٢٧**: الوكيل ٢٪ × نصيب العربية ٨٠٬٠٠٠ = ١٬٦٠٠،
//    والفرق ٤٠٠ بيروح ديزل. مثاله: ناولون ١٠٬٠٠٠/عربية ٨٬٠٠٠ ⇒ ١٦٠ بدل ٢٠٠.)
//   ٦١٬٥٠٠ ⇒ العميل بيدفع ٦٣٬٣٤٥ = مالك ٤٩٬٢٠٠ (٨٠٪ × النولون) + وكيل ٩٨٤ + ديزل ٥٬١٦٦ + تأمين ٧٬٩٩٥
//   (تصحيح ١ يناير ٢٠٢٧: الهيدر كان مكتوب ٤٩٬٥٠٠/٤٬٦٢٠ — سعر المورد — والسطر ٢٨ كان صح على ٤٩٬٢٠٠.
//    القاعدة المقفولة RULE-MONEY-MODEL-FINAL: المالك ٨٠٪ × النولون، وسعر المورد بيان مرجعي.)
// node test/money-model-identity-1231.test.js
const MR = require('../moneyrule');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v || 0) * 100) / 100;

const CFG = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0, diesel: 0.07, ins_mode: 'percent', ins_off: false };

function check(clientPrice, ownerPrice, want) {
  const s = MR.split(clientPrice, ownerPrice, { cfg: CFG, hasAgent: true });
  ok(!!s && s.ok, 'التوزيع رجع: ' + clientPrice + '/' + ownerPrice, s && s.code);
  if (!s || !s.ok) return;
  // تصحيح الهوية ٢ يناير ٢٠٢٧: ديزل الإجمالي جوّاه الوكيل والتأمين — جمعهم على المالك كان بيعدّهم مرتين.
  const sum = r2(s.owner + s.diesel);
  ok(r2(s.pre_vat) === want.client, 'العميل بيدفع ' + want.client + ' (' + clientPrice + ')', r2(s.pre_vat));
  ok(r2(s.owner) === want.owner, 'المالك بياخد سعر المورد كامل ' + want.owner, r2(s.owner));
  ok(r2(s.agent) === want.agent, 'الوكيل ٢٪ × B = ' + want.agent, r2(s.agent));
  ok(r2(s.insurance_reserve) === want.ins, 'التأمين ١٣٪ من سعر العميل = ' + want.ins, r2(s.insurance_reserve));
  ok(r2(s.diesel) === want.diesel, 'ديزل = الباقي = ' + want.diesel, r2(s.diesel));
  ok(Math.abs(sum - want.client) < 0.005, 'الهوية: مالك + ديزل = العميل (' + sum + ')', { sum, client: want.client });
  ok(Math.abs(r2(s.owner + s.diesel) - r2(s.pre_vat)) < 0.005, 'مفيش جنيه ضايع ولا زيادة', { sum, pre_vat: r2(s.pre_vat) });
}

// B-IS-INPUT (٢ يناير ٢٠٢٧، أمر main): الوسيط التاني = الناولون B. النموذج المقفول: وكيل ٢٪ × B · ديزل ٢٣٪ × B.
check(103000, 100000, { client: 103000, owner: 80000, agent: 2000, ins: 13000, diesel: 23000 });  // B = 100,000
// B = 49,500 ÷ 0.8 = 61,875 ⇒ تأمين 8,043.75 · وكيل 1,237.50 · إداري 1,856.25 · ديزل = الباقي
// OLD-MODEL-MONEY-TESTS-08 (١ يناير ٢٠٢٧، أمر main): التوقعات القديمة كانت المالك = سعر المورد كامل (٤٩٬٢٠٠)،
//   والوكيل ٢٪ × سعر العميل (٩٨٤)، والتأمين ١٣٪ × سعر العميل (٧٬٩٩٥) — وده اللي كان بيكسر الجمع بـ٣٩٠.
//   الموديل المقفول: المالك ٨٠٪ × الأساس (٦١٬٨٧٥) = ٤٩٬٥٠٠ · الوكيل ٢٪ × نصيب العربية = ٩٩٠ ·
//   التأمين ١٣٪ × الأساس = ٨٬٠٤٣٫٧٥ · والجمع = ٦٣٬٣٤٥ اللي العميل بيدفعه.
check(63731.25, 61875, { client: 63731.25, owner: 49500, agent: 1237.5, ins: 8043.75, diesel: 14231.25 });  // B = 61,875

console.log('money-model-identity-1231: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
