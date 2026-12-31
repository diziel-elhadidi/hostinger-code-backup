'use strict';
// test/money-model-identity-1231.test.js
// نموذج محمد ٣١ ديسمبر ٢٠٢٦ (رسالة 323719925): الهوية لازم تتحقق بالقرش.
//   ١٠٠٬٠٠٠ ⇒ العميل بيدفع ١٠٣٬٠٠٠ = مالك ٨٠٬٠٠٠ + وكيل ٢٬٠٠٠ + ديزل ٨٬٠٠٠ + تأمين محجوز ١٣٬٠٠٠
//   ٦١٬٥٠٠ ⇒ العميل بيدفع ٦٣٬٣٤٥ = مالك ٤٩٬٥٠٠ + وكيل ١٬٢٣٠ + ديزل ٤٬٦٢٠ + تأمين ٧٬٩٩٥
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
  const sum = r2(s.owner + s.agent + s.diesel + s.insurance_reserve);
  ok(r2(s.pre_vat) === want.client, 'العميل بيدفع ' + want.client + ' (' + clientPrice + ')', r2(s.pre_vat));
  ok(r2(s.owner) === want.owner, 'المالك بعد خصم الوكيل ' + want.owner, r2(s.owner));
  ok(r2(s.agent) === want.agent, 'الوكيل ٢٪ من سعر العميل = ' + want.agent, r2(s.agent));
  ok(r2(s.insurance_reserve) === want.ins, 'التأمين ١٣٪ من سعر العميل = ' + want.ins, r2(s.insurance_reserve));
  ok(r2(s.diesel) === want.diesel, 'ديزل (إجمالي) = الباقي = ' + want.diesel, r2(s.diesel));
  ok(Math.abs(sum - want.client) < 0.005, 'الهوية: مالك + وكيل + ديزل + تأمين = العميل (' + sum + ')', { sum, client: want.client });
  ok(Math.abs(r2(s.owner + s.agent + s.diesel + s.insurance_reserve) - r2(s.pre_vat)) < 0.005, 'مفيش جنيه ضايع ولا زيادة', { sum, pre_vat: r2(s.pre_vat) });
}

check(103000, 80000, { client: 103000, owner: 78000, agent: 2000, ins: 13000, diesel: 10000 });  // T = السعر النهائي · الوكيل بيتخصم من نصيب المالك (قرار 324833143)
// B = 49,500 ÷ 0.8 = 61,875 ⇒ تأمين 8,043.75 · وكيل 1,237.50 · إداري 1,856.25 · ديزل = الباقي
check(63345, 49500, { client: 63345, owner: 47970, agent: 1230, ins: 7995, diesel: 6150 });

console.log('money-model-identity-1231: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
