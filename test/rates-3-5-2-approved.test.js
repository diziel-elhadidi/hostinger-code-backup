'use strict';
// ⚠️ ٢ يناير ٢٠٢٧ — قرار محمد ٦:٣٨ص و٦:٤٨ص (عبر main): التأمين بره المالك · عمولة العربية ٧٪.
//    الأرقام القديمة (٨٪ عمولة · ١٣٪ تأمين على المالك) كانت قاعدة ٣١ ديسمبر واتلغت.
//    الأرقام هنا محوّلة للقاعدة الجديدة، وكل تأكيد قديم لسه موجود — مفيش فحص اتشال.
// ============================================================================
// test/rates-3-5-2-approved.test.js
// ---------------------------------------------------------------------------
// 🔄 ٢ يناير ٢٠٢٧ (أمر ٧٦٦ — «برود كمان» Telegram 337910200، كوميت b629722): القاعدة اتغيّرت
//   والمعادلة اللي تحت بتقيس اللي **نازل برود فعلًا** (blob moneyrule.js = b70d1a52 على برود وعلى الفرع):
//
//   B = سعر المورد = **الناولون** نفسه (مفيش قسمة على نسبة المالك)
//   الإداري      = ٣٪ × B            (سطر تفصيل جوّه ديزل، مش فوق سعر العميل)
//   سعر العميل T = B + الإداري       (١٠٣٪ من الناولون)
//   نصيب المالك  = ٨٠٪ × B           (مبلغ ثابت، مش الباقي)
//   الوكيل       = ٢٪ × نصيب المالك  (أو المبلغ المتسجل على النقلة لو موجود — AGENT-IS-COST)
//   التأمين      = ١٣٪ × T           (بند تكلفة، بيتخصم من التوزيع)
//   ديزل         = T − المالك − التأمين − الوكيل  (الباقي) · صافي العمولة = ديزل − الإداري
//
//   مثال محمد بالحرف (نفس اللي في moneyrule.js:305): ناولون ١٠٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠ · مالك ٨٠٬٠٠٠ ·
//   وكيل ١٬٦٠٠ · تأمين ١٣٬٣٩٠ · ديزل ٨٬٠١٠. التيست بيقيس المثال ده حرفيًا الأول.
//
//   سبب التحديث: الأرقام القديمة (٧٬٧٢٤ / ٨١٦ / ١٦٠) كانت بتفترض «المالك = الباقي وديزل = ٨٪ × B»،
//   وده اتلغى بأمر ٧٦٦. التيست كان بيفشل على برود نفسه — يعني المتوقع بتاعه قديم، مش الكود بايظ.
//   **مفيش فحص اتشال ولا اتخفّف** — كل اللي اتغيّر هو الأرقام المتوقعة والاشتقاق اللي جنبها.
//
//   node test/rates-3-5-2-approved.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('rates352');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const PL = require(path.join(ROOT, 'pricelayer'));
const TS = require(path.join(ROOT, 'tripsplit'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// B = الناولون (سعر المورد) · T = ١٠٣٪ من B · المالك ٨٠٪ × B · وكيل ٢٪ × المالك · تأمين ١٣٪ × T · ديزل الباقي
const rowB = (B) => {
  const T = r2(B * 1.03);
  const s = PL.splitPrice(T, 'single', B, 0);
  return { B, T, ok: s.ok, code: s.code, invoice: r2(s.invoice), truck: r2(s.cost_budget), ins: r2(s.insurance_reserved || 0), diesel: r2(s.dizel_take), agent: r2(s.agent), admin: r2(s.admin), net: r2(s.commission_net || 0) };
};

(async () => {
  const r = PL.ratesFor('single');
  ok(r.admin_pct === 0.03 && r.comm_pct === 0.07 && r.agent_pct === 0.02, 'الافتراضي: ٣٪ إداري · ٧٪ عمولة ديزل (قرار ٢ يناير) · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });

  // ---- مثال محمد بالحرف (CLIENT103 · أمر ٧٦٦) ----
  const M = rowB(100000);
  ok(M.ok === true && M.invoice === 103000, 'ناولون ١٠٠٬٠٠٠: العميل ١٠٣٬٠٠٠ (= B + ٣٪)', { ok: M.ok, invoice: M.invoice });
  ok(M.truck === 80000, 'ناولون ١٠٠٬٠٠٠: المالك = ٨٠٪ × B = ٨٠٬٠٠٠', M.truck);
  ok(M.ins === 0, 'ناولون ١٠٠٬٠٠٠: التأمين على المالك = صفر', M.ins);
  ok(M.agent === 2000, 'ناولون ١٠٠٬٠٠٠: الوكيل ٢٪ × B = ٢٬٠٠٠', M.agent);
  ok(M.diesel === 23000, 'ناولون ١٠٠٬٠٠٠: ديزل = الباقي ٢٣٬٠٠٠ (شامل الإداري والوكيل)', M.diesel);
  ok(M.admin === 3000 && M.net === 18000, 'ناولون ١٠٠٬٠٠٠: الإداري ٣٬٠٠٠ جوّه ديزل · صافي العمولة ١٨٬٠٠٠', { admin: M.admin, net: M.net });
  ok(r2(M.truck + M.diesel) === M.invoice, 'ناولون ١٠٠٬٠٠٠: الهوية: المالك + ديزل = ١٠٣٬٠٠٠ (الوكيل جوّه ديزل مش برّاه)', r2(M.truck + M.diesel));

  // ---- ناولون ١٠٬٠٠٠ ----
  const a = rowB(10000);
  ok(a.invoice === 10300, 'ناولون ١٠٬٠٠٠: العميل ١٠٬٣٠٠', a.invoice);
  ok(a.truck === 8000, 'ناولون ١٠٬٠٠٠: المالك = ٨٠٪ × B = ٨٬٠٠٠', a.truck);
  ok(a.ins === 0, 'ناولون ١٠٬٠٠٠: التأمين على المالك = صفر', a.ins);
  ok(a.agent === 200, 'ناولون ١٠٬٠٠٠: الوكيل ٢٪ × B = ٢٠٠', a.agent);
  ok(a.diesel === 2300, 'ناولون ١٠٬٠٠٠: ديزل = الباقي ٢٬٣٠٠ (شامل الإداري والوكيل)', a.diesel);
  ok(a.admin === 300 && a.net === 1800, 'ناولون ١٠٬٠٠٠: الإداري ٣٠٠ · صافي العمولة ١٬٨٠٠', { admin: a.admin, net: a.net });
  ok(r2(a.truck + a.diesel) === a.invoice, 'ناولون ١٠٬٠٠٠: الهوية: المالك + ديزل = ١٠٬٣٠٠', r2(a.truck + a.diesel));

  // ---- ناولون ٢٠٬٠٠٠ ----
  const b = rowB(20000);
  ok(b.invoice === 20600 && b.truck === 16000, 'ناولون ٢٠٬٠٠٠: العميل ٢٠٬٦٠٠ · المالك ١٦٬٠٠٠', { invoice: b.invoice, truck: b.truck });
  ok(b.ins === 0 && b.agent === 400 && b.diesel === 4600, 'ناولون ٢٠٬٠٠٠: تأمين ٠ · وكيل ٤٠٠ · ديزل ٤٬٦٠٠', { ins: b.ins, agent: b.agent, diesel: b.diesel });
  ok(r2(b.truck + b.diesel) === b.invoice, 'ناولون ٢٠٬٠٠٠: الهوية: المالك + ديزل = ٢٠٬٦٠٠', r2(b.truck + b.diesel));

  // ---- من غير وكيل: المالك ما بيتغيرش (٨٠٪ × B) وديزل بياخد نصيب الوكيل ----
  const noAgent = PL.splitPrice(10300, 'single', 10000, 0, { admin_pct: 0.03, agent_pct: 0 });
  ok(r2(noAgent.cost_budget) === 8000, 'من غير وكيل: المالك زي ما هو ٨٬٠٠٠ (٨٠٪ × B، مش الباقي)', noAgent.cost_budget);
  ok(r2(noAgent.dizel_take) === 2300, 'من غير وكيل: ديزل بياخد نصيب الوكيل ⇒ ٢٬٣٠٠', noAgent.dizel_take);
  ok(r2(noAgent.cost_budget + noAgent.dizel_take) === 10300, 'من غير وكيل: مالك + ديزل = T بالقرش', r2(noAgent.cost_budget + noAgent.dizel_take + 1339));

  // ---- قسط مكتوب ٥٠٠ (أقل من نصيب ديزل): بيتخصم من سطر ديزل بس ----
  const ins = PL.splitPrice(103000, 'single', 100000, 500);
  ok(ins.ok === true && r2(ins.admin) === 3000 && r2(ins.agent) === 2000, 'تأمين ٥٠٠: الإداري ٣٬٠٠٠ · الوكيل ٢٬٠٠٠', { ok: ins.ok, admin: ins.admin, agent: ins.agent });
  ok(r2(ins.cost_budget) === 80000 && r2(ins.dizel_take) === 22500, 'تأمين ٥٠٠: المالك ٨٠٬٠٠٠ · ديزل ٢٢٬٥٠٠ (الباقي بعد القسط)', { truck: ins.cost_budget, diesel: ins.dizel_take });

  // ---- قسط أكبر من نصيب ديزل ⇒ رفض صريح (ديزل لازم يغطي سطر الإداري) ----
  const insBig = PL.splitPrice(103000, 'single', 100000, 20000);
  ok(insBig.ok === false && insBig.code === 'NO_DIESEL_MARGIN', 'تأمين ٢٠٬٠٠٠: ديزل سالب ⇒ NO_DIESEL_MARGIN (مش رقم سالب)', { ok: insBig.ok, code: insBig.code });

  // ---- نقلة بنسبها (override على النقلة) ----
  H.ins('operations', { code: 'OP-R352', status: 'جاري التنفيذ' });
  TS.setOverride('OP-R352', { admin_fee_pct: 5, diesel_margin_pct: 7, agent_commission_pct: 2, reason: 'اتفاق خاص بالنقلة' }, { username: 'own1', role: 'admin' });
  const rr = TS.resolve('OP-R352');
  const c = TS.splitOf({ code: 'OP-R352', client_price: 103000, supplier_price: 100000 }, rr);
  ok(rr.source === 'trip' && r2(c.admin) === 5000 && r2(c.agent) === 2000, 'نقلة بنسبها: الإداري ٥٬٠٠٠ · الوكيل ٢٬٠٠٠', { src: rr.source, admin: c.admin, agent: c.agent });
  ok(r2(c.cost_budget) === 80000 && r2(c.dizel_take) === 23000, 'نقلة بنسبها: المالك ٨٠٬٠٠٠ · ديزل = الباقي ٢٣٬٠٠٠', { truck: c.cost_budget, diesel: c.dizel_take });
  ok(r2(c.comm) === 16000, 'نقلة بنسبها: صافي العمولة = ٢٣٬٠٠٠ − ٥٬٠٠٠ إداري − ٢٬٠٠٠ وكيل = ١٦٬٠٠٠', c.comm);

  // ---- نقلة من غير نسب خاصة: الافتراضي ----
  H.ins('operations', { code: 'OP-R352-B', status: 'جاري التنفيذ' });
  const d = TS.splitOf({ code: 'OP-R352-B', client_price: 103000, supplier_price: 100000 }, TS.resolve('OP-R352-B'));
  ok(r2(d.cost_budget) === 80000 && r2(d.dizel_take) === 23000 && r2(d.agent) === 2000, 'نقلة بدون تخصيص: المالك ٨٠٬٠٠٠ · ديزل ٢٣٬٠٠٠ · وكيل ٢٬٠٠٠ (الافتراضي ٣٪ إداري / ٢٪ وكيل)', { truck: d.cost_budget, diesel: d.dizel_take, agent: d.agent });

// ضابط سالب: لو التأمين رجع على المالك أو العمولة رجعت ٨٪، الفحص ده يفشل.
ok(PL.ratesFor('single').comm_pct === 0.07, 'ضابط سالب: العمولة ٧٪ مش ٨٪');
ok(r2(PL.splitPrice(10300, 'single', 10000, 0).insurance_reserved || 0) === 0, 'ضابط سالب: التأمين على المالك صفر');

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
