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

const CFG = { owner: 0.80, admin: 0.03, agent: 0.02, ins_reserve: 0.13, vat: 0, diesel: 0.08, ins_mode: 'percent', ins_off: false };

function check(clientPrice, ownerPrice, want) {
  const s = MR.split(clientPrice, ownerPrice, { cfg: CFG, hasAgent: true });
  ok(!!s && s.ok, 'التوزيع رجع: ' + clientPrice + '/' + ownerPrice, s && s.code);
  if (!s || !s.ok) return;
  const sum = r2(s.owner + s.agent + s.diesel + s.insurance_reserve);
  ok(r2(s.pre_vat) === want.client, 'العميل بيدفع ' + want.client + ' (' + clientPrice + ')', r2(s.pre_vat));
  ok(r2(s.owner) === want.owner, 'المالك كامل ' + want.owner, r2(s.owner));
  ok(r2(s.agent) === want.agent, 'الوكيل ٢٪ من سعر العميل = ' + want.agent, r2(s.agent));
  ok(r2(s.insurance_reserve) === want.ins, 'التأمين ١٣٪ من سعر العميل = ' + want.ins, r2(s.insurance_reserve));
  ok(r2(s.diesel) === want.diesel, 'ديزل (إجمالي) = الباقي = ' + want.diesel, r2(s.diesel));
  // الهوية الجديدة (٣١ ديسمبر، نموذج main): الوكيل **جوّه** ديزل — فالعميل = مالك + تأمين + ديزل
  const sumB = r2(s.owner + s.insurance_reserve + s.diesel);
  ok(Math.abs(sumB - want.client) < 0.005, 'الهوية: مالك + تأمين + ديزل = العميل (' + sumB + ')', { sum: sumB, client: want.client });
  ok(Math.abs(r2(s.diesel_net + s.admin + s.agent) - r2(s.diesel)) < 0.005, 'ديزل = صافي + إداري + وكيل (' + r2(s.diesel_net + s.admin + s.agent) + ')', { net: s.diesel_net, admin: s.admin, agent: s.agent, diesel: s.diesel });
  ok(Math.abs(sumB - r2(s.pre_vat)) < 0.005, 'مفيش جنيه ضايع ولا زيادة', { sumB, pre_vat: r2(s.pre_vat) });
}

check(101000, 80000, { client: 101000, owner: 80000, agent: 1600, ins: 13000, diesel: 8000 });  // T = السعر النهائي · الوكيل بيتخصم من نصيب المالك (قرار 324833143)
// B = 49,500 ÷ 0.8 = 61,875 ⇒ تأمين 8,043.75 · وكيل 1,237.50 · إداري 1,856.25 · ديزل = الباقي
check(62493.75, 49500, { client: 62493.75, owner: 49500, agent: 990, ins: 8043.75, diesel: 4950 });

console.log('money-model-identity-1231: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
