'use strict';
// SPLIT-SUMS-TO-TOTAL — بنود الموديل لازم تجمع على اللي العميل بيدفعه بالقرش (١ يناير ٢٠٢٧، أمر main)
//   الموديل المقفول: ٨٠٬٠٠٠ عربية + ٨٬٠٠٠ ديزل + ٢٬٠٠٠ وكيل + ١٣٬٠٠٠ تأمين = ١٠٣٬٠٠٠ (والعميل بيدفع ١٠٣٬٠٠٠).
//   العيب اللي اتمسك: التأمين كان ١٣٪ × إجمالي العميل ⇒ ١٣٬٣٩٠، فالمجموع ١٠٣٬٣٩٠ على عميل بيدفع ١٠٣٬٠٠٠.
//   الفحص بيقيس الجمع نفسه على ١٠ أحجام، مش رقم واحد محفوظ.
// node test/SPLIT-SUMS-TO-TOTAL.test.js
const MR = require('../moneyrule');
const RD = require('../ratedefaults');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// النسب المقفولة — من الإعدادات/القاعدة، مش أرقام مكتوبة في التيست
const CFG = {
  owner: 0.8, diesel: 0.08, agent: 0.02, admin: 0.03,
  ins_reserve: 0.13, vat: 0.14,
  ins_mode: 'percent', ins_off: false, ins_fixed: 0,
};

const cases = [10000, 25000, 50000, 80000, 100000, 137500, 200000, 333333.33, 500000, 1250000];
for (const B of cases) {
  const T = r2(B);                       // سعر النقل قبل الإداري = الأساس B
  const ownerPrice = r2(B * CFG.owner);  // سعر المالك = ٨٠٪ × B
  // B-IS-INPUT: الوسيط الأول في moneyrule.split هو سعر العميل (B + إداري) مش الأساس B
  const s = MR.split(r2(B * (1 + CFG.admin)), B, { cfg: CFG, hasAgent: true });   // الوسيط التاني = الناولون B (مش نصيب المالك)
  if (!s || s.ok === false) { ok(false, 'الحالة ' + B + ': الحساب رفض', JSON.stringify(s).slice(0, 160)); continue; }
  const clientPays = r2(T + s.admin);    // اللي العميل بيدفعه = سعر النقل + الإداري
  // تصحيح الهوية ٢ يناير ٢٠٢٧: ديزل **الإجمالي** = العميل − المالك، وجواه الوكيل والتأمين.
  //   الجمع القديم (مالك + ديزل + وكيل + تأمين) كان بيعدّ الوكيل والتأمين مرتين.
  const sum = r2(r2(s.owner) + r2(s.diesel));
  ok(Math.abs(sum - clientPays) <= 0.01, 'الحالة ' + B + ': المالك + ديزل = اللي العميل بيدفعه', 'المجموع ' + sum + ' · العميل ' + clientPays + ' · فرق ' + r2(sum - clientPays));
  const net = r2(r2(s.diesel) - r2(s.agent) - r2(s.insurance_reserve));
  // الحقل اللي معناه «صافي ديزل» = diesel_net_after_agent_and_insurance (٨ على B = ١٠٠).
  //   `diesel_net` سايب تعريفه القديم (بعد الإداري) زي ما هو — مش هنغيّر اسم حقل مستخدم.
  const _dnet = s.diesel_net_after_agent_and_insurance !== undefined ? r2(s.diesel_net_after_agent_and_insurance) : r2(s.diesel_net);
  ok(Math.abs(net - _dnet) <= 0.01, 'الحالة ' + B + ': صافي ديزل = ديزل − وكيل − تأمين', 'صافي ' + net + ' · الحقل ' + _dnet);
  // والتأمين على الأساس B مش على إجمالي العميل
  ok(Math.abs(r2(s.insurance_reserve) - r2(B * CFG.ins_reserve)) <= 0.01, 'الحالة ' + B + ': التأمين ١٣٪ × الأساس B', s.insurance_reserve + ' ≠ ' + r2(B * CFG.ins_reserve));
}

// الحالة المرجعية: الأساس ١٠٠٬٠٠٠ ⇒ العميل بيدفع ١٠٣٬٠٠٠، والتأمين ١٣٬٠٠٠، والجمع ١٠٣٬٠٠٠.
// ملاحظة مفتوحة (مش قرار التيست): الوكيل ٢٪ × نصيب العربية (قرار main ١ يناير، منفّذ) = ١٬٦٠٠،
//   فديزل ٨٬٤٠٠. أرقام الموديل المقفول (٢٬٠٠٠ وكيل / ٨٬٠٠٠ ديزل) تعني وكيل ٢٪ × الأساس B.
//   الفحص هنا بيقيس **الجمع** والتأمين — الفرق بين التوزيعين بيتحسم بقرار، والجمع سليم في الحالتين.
{
  const s = MR.split(103000, 100000, { cfg: CFG, hasAgent: true });
  ok(!!s && r2(s.owner) === 80000 && r2(s.insurance_reserve) === 13000 && r2(s.admin) === 3000,
    'الحالة المرجعية ١٠٠٬٠٠٠: عربية ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · إداري ٣٬٠٠٠',
    JSON.stringify(s && { owner: s.owner, ins: s.insurance_reserve, admin: s.admin }));
  ok(!!s && r2(r2(s.owner) + r2(s.diesel)) === 103000, 'والمالك + ديزل = ١٠٣٬٠٠٠ (اللي العميل بيدفعه)', s && r2(s.owner + s.diesel));
  ok(!!s && r2(s.agent) === 1600 && r2(s.diesel) === 8400, 'الوكيل ٢٪ × نصيب العربية (٨٠٬٠٠٠) = ١٬٦٠٠ · ديزل ٨٬٤٠٠ — التوزيع المنفّذ', s && JSON.stringify({ agent: s.agent, diesel: s.diesel }));
}


// المسار الحقيقي في pricelayer: سعر العميل بييجي **شامل الإداري** (١٠٣٬٠٠٠) وسعر المالك ٨٠٬٠٠٠،
//   فالأساس B = ١٠٠٬٠٠٠ ≠ T. ده بالظبط اللي كشف الـ٣٩٠ والـ٢٤٠٠: التأمين كان × T والمالك × T.
for (const B of [50000, 100000, 250000]) {
  const T = r2(B * 1.03), ownerPrice = r2(B * CFG.owner);
  // B-IS-INPUT: الوسيط التاني = الناولون B (مش نصيب المالك) — pricelayer بتبعت سعر المورد = B
  const s = MR.split(T, B, { cfg: CFG, hasAgent: true, adminBase: B });
  if (!s || s.ok === false) { ok(false, 'مسار pricelayer ' + B + ': الحساب رفض', JSON.stringify(s).slice(0, 140)); continue; }
  ok(r2(s.owner) === ownerPrice, 'مسار pricelayer ' + B + ': المالك = ٨٠٪ × الأساس (مش × الإجمالي)', s.owner + ' ≠ ' + ownerPrice);
  ok(r2(s.insurance_reserve) === r2(B * CFG.ins_reserve), 'مسار pricelayer ' + B + ': التأمين ١٣٪ × الأساس', s.insurance_reserve);
  const sum = r2(r2(s.owner) + r2(s.diesel));
  ok(sum === T, 'مسار pricelayer ' + B + ': البنود = ١٠٣٪ × الأساس (اللي العميل بيدفعه)', sum + ' ≠ ' + T);
  ok(r2(s.admin) === r2(B * CFG.admin), 'مسار pricelayer ' + B + ': الإداري مرة واحدة (٣٪ × الأساس)', s.admin);
}

console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
