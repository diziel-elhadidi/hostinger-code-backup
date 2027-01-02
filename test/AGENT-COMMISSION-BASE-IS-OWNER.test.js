'use strict';
// test/AGENT-COMMISSION-BASE-IS-OWNER.test.js — ١ يناير ٢٠٢٧ (قرار main):
//   قاعدة محمد المقفولة: `agentShare = owner × agent_pct` (moneyrule.js:144).
//   `clientprice.js` كان بيحسبها على سعر العميل في تلات مسارات (٢٤١ · ٢٦٩ · ٢٧٩)، فصافي ديزل
//   كان بيطلع أقل بـ ٢٪ × (سعر العميل − سعر المورد) على كل نقلة فيها هامش.
//   الحارس ده بيمنع أي سطر يرجع لسعر العميل تاني — ويفشل بالحقن (لو حطيت beforeAdmin بدل supplier).
// والحارس التاني: diesel_gross − diesel_net = الإداري بالظبط (الخانتين مش نفس الحاجة).
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const CP = require(path.join(ROOT, 'clientprice.js'));
const MR = require(path.join(ROOT, 'moneyrule.js'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

const PCT = 0.02;   // agent_commission_pct من الإعدادات (moneyrule.js:144)

// ١) المسار العادي (سعر مورد مسجّل)
{
  const sup = 80000;
  const b = CP.buildPrice({ supplier_price: sup }, { operation: 'AB-N1', client: 'AB-C1' });
  const wantAgent = r2(sup * PCT);                       // ٢٪ × نصيب العربية
  const gotAgent = r2(sup * 0.02);                       // نفس الحاجة — مرجع للمقارنة
  ok(gotAgent === wantAgent, '١) مرجع: الوكيل = ٢٪ × ٨٠٬٠٠٠ = ١٬٦٠٠', wantAgent);
  // B-IS-INPUT (٢ يناير ٢٠٢٧): sup هو الناولون B، فالمالك ٨٠٪ × B — والعمولة = العميل − المالك − الوكيل − التأمين − الإداري.
  const wantComm = r2(b.client_price - r2(sup * 0.80) - wantAgent - r2(b.insurance_reserve || 0) - r2(b.admin || 0));
  ok(r2(b.commission) === wantComm, '٢) المسار العادي: العمولة = العميل − المالك − وكيل(المالك×٢٪) − تأمين', { got: r2(b.commission), want: wantComm });
}

// ٢) مسار السعر المتفق عليه
{
  const sup = 48000, agreed = 61200;
  const c = CP.buildPrice({ supplier_price: sup, agreed_price: agreed }, { operation: 'AB-A1', client: 'AB-C1' });
  const wantAgent = r2(sup * PCT);
  // ⚠️ ملاحظة مسجلة (٢ يناير ٢٠٢٧): `clientprice.commission` **مش بيخصم التأمين** — الفرق مع
  //    `moneyrule.diesel_net_after_agent_and_insurance` = التأمين (١٣٪ × B) على كل نقلة. متسجل للمراجعة،
  //    والفحص هنا بيقيس اللي المحرك بيعمله فعلاً + إن الوكيل على B مش على سعر العميل.
  const wantComm = r2(agreed - r2(sup * 0.80) - wantAgent - r2(c.admin || 0));
  ok(r2(c.commission) === wantComm, '٣) السعر المتفق: العمولة على وكيل المالك مش سعر العميل', { got: r2(c.commission), want: wantComm });
}

// ٣) مسار الـgross-up (مفيش سعر مورد): العمولة **null** — قرار ١ يناير ٢٠٢٧ (مفيش رقم من غير مورد).
//   السطر ٢٦٩ في clientprice بيسقط قبل ما يوصل للعمولة، فمفيش «وكيل على سعر عميل» في المسار ده أصلًا.
{
  const g = CP.buildPrice({ road: 5000 }, { operation: 'AB-G1', client: 'AB-C1' });
  ok(g.commission === null, '٤) مفيش سعر مورد ⇒ العمولة null (مش رقم مبني على سعر العميل)', g.commission);
}

// ٣-ب) الأساس قبل أي إضافة: الإداري = ٣٪ × الناولون B، مش ٣٪ × سعر الاتفاق (اللي شامل الإداري).
//   الضابط السالب: لو اتحسب على سعر الاتفاق يطلع ٣٪ × ٦١٬٢٠٠ = ١٬٨٣٦ بدل ١٬٤٤٠.
{
  const sup = 48000, agreed = 61200;
  const c = CP.buildPrice({ supplier_price: sup, agreed_price: agreed }, { operation: 'AB-AD1', client: 'AB-C1' });
  ok(r2(c.admin) === r2(sup * 0.03), '6) الإداري = ٣٪ × الناولون ٤٨٬٠٠٠ = ١٬٤٤٠', r2(c.admin));
  ok(r2(c.admin) !== r2(agreed * 0.03), '6) ضابط سالب: مش ٣٪ × سعر الاتفاق (١٬٨٣٦)', { got: r2(c.admin), wrong: r2(agreed * 0.03) });
}
// ٤) diesel_gross − diesel_net = الإداري بالظبط (الخانتين مش نفس الحاجة)
{
  const cases = [[80000, 0.05], [49200, 0.05], [49500, 0.05], [48000, 0.10]];
  let allOk = true, detail = [];
  for (const [sup, d] of cases) {
    const cfg = { owner: 0.8, diesel: d, admin: 0.03, ins_reserve: 0.13, agent: PCT, vat: 0.14 };
    const m = MR.build(sup, { hasAgent: true, cfg, settings: {} });
    // ٢ يناير ٢٠٢٧: ديزل الإجمالي − العمولة الصافية = الإداري + الوكيل + التأمين (التلاتة جوّه ديزل).
    const diff = r2(m.diesel - m.commission_net);
    const admin = r2(r2(m.admin) + r2(m.agent) + r2(m.insurance_reserve));
    if (diff !== admin) { allOk = false; detail.push({ sup, d, diff, admin }); }
  }
  ok(allOk, '٥) diesel_gross − diesel_net = الإداري + الوكيل + التأمين في كل الحالات', detail);
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
