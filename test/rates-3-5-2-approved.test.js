'use strict';
// ============================================================================
// test/rates-3-5-2-approved.test.js
// ⚠️ ٢٥ ديسمبر ٢٠٢٦ ٢:١٧: جدول ٣/٥/٢ (رسالة 250146681) **اتلغى**. القرار الساري: عمولة ديزل **٢٠٪**.
//   إداري ٣٪ **فوق سعر العميل** · عمولة ديزل ٢٠٪ بتتخصم من السعر والباقي للعربية ·
//   عمولة الوكيل ٢٪ بتتخصم من **نصيب ديزل**.
//
// المثال المعتمد (نفس المثال القديم بالسعر، بأرقام الـ٢٠٪):
//   ١٠٬٠٠٠ → العميل ١٠٬٣٠٠ · العربية ٨٬٠٠٠ · ديزل ٢٬١٠٠ · الوكيل ٢٠٠
//   ٢٠٬٠٠٠ → العميل ٢٠٬٦٠٠ · العربية ١٦٬٠٠٠ · ديزل ٤٬٢٠٠ · الوكيل ٤٠٠
// (الملف محتفظ باسمه للتاريخ؛ التيست الأساسي للقرار بقى test/agent-comm-20pct-1225.test.js)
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

const row = (P) => {
  const s = PL.splitPrice(P, 'single', null, 0);
  return { invoice: r2(s.invoice), truck: r2(s.cost_budget), diesel: r2(s.dizel_take), agent: r2(s.agent), admin: r2(s.admin), comm: r2(s.comm), from: s.agent_from };
};

(async () => {
  const r = PL.ratesFor('single');
  ok(r.admin_pct === 0.03 && r.comm_pct === 0.20 && r.agent_pct === 0.02, 'الافتراضي: ٣٪ إداري · ٢٠٪ عمولة ديزل · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
  ok(r.agent_from === 'dizel_share', 'الوكيل بيتخصم من نصيب ديزل (مش من العربية ومش بند مستقل)', r.agent_from);

  const a = row(10000);
  ok(a.invoice === 10300, '١٠٬٠٠٠: العميل بيدفع ١٠٬٣٠٠ (١٠٬٠٠٠ + ٣٪ إدارية فوق السعر)', a.invoice);
  ok(a.truck === 8000, '١٠٬٠٠٠: العربية بتاخد ٨٬٠٠٠ (١٠٬٠٠٠ − ٢٠٪ عمولة)', a.truck);
  ok(a.diesel === 2100, '١٠٬٠٠٠: ديزل بتاخد ٢٬١٠٠ (٣٠٠ إداري + ٢٬٠٠٠ عمولة − ٢٠٠ للوكيل)', a.diesel);
  ok(a.agent === 200, '١٠٬٠٠٠: الوكيل ٢٠٠', a.agent);
  ok(r2(a.truck + a.diesel + a.agent) === a.invoice, '١٠٬٠٠٠: الإجمالي بيقفل على ١٠٬٣٠٠', a.truck + a.diesel + a.agent);

  const b = row(20000);
  ok(b.invoice === 20600, '٢٠٬٠٠٠: العميل بيدفع ٢٠٬٦٠٠', b.invoice);
  ok(b.truck === 16000, '٢٠٬٠٠٠: العربية بتاخد ١٦٬٠٠٠', b.truck);
  ok(b.diesel === 4200, '٢٠٬٠٠٠: ديزل بتاخد ٤٬٢٠٠', b.diesel);
  ok(b.agent === 400, '٢٠٬٠٠٠: الوكيل ٤٠٠', b.agent);
  ok(r2(b.truck + b.diesel + b.agent) === b.invoice, '٢٠٬٠٠٠: الإجمالي بيقفل على ٢٠٬٦٠٠', b.truck + b.diesel + b.agent);

  // الوكيل من نصيب ديزل مش من العربية: لو شيلنا الوكيل، العربية ما بتتغيرش وديزل تزيد
  const noAgent = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0 });
  ok(r2(noAgent.cost_budget) === r2(a.truck), 'شيل عمولة الوكيل مابيغيّرش اللي العربية بتاخده (مش بتتخصم منها)', { withAgent: a.truck, without: noAgent.cost_budget });
  ok(r2(noAgent.dizel_take) === r2(a.diesel + a.agent), 'اللي اتشال من الوكيل بيروح لنصيب ديزل', { diesel_no_agent: noAgent.dizel_take, diesel: a.diesel, agent: a.agent });

  // التأمين بيتخصم قبل التوزيع، والإداري بيتحسب على الوعاء بعده
  const ins = PL.splitPrice(10000, 'single', null, 2000);
  ok(r2(ins.base) === 8000 && r2(ins.admin) === 240 && r2(ins.comm) === 1600 && r2(ins.agent) === 160, 'تأمين ٢٬٠٠٠: الوعاء ٨٬٠٠٠ · إداري ٢٤٠ · عمولة ١٬٦٠٠ · وكيل ١٦٠', { base: ins.base, admin: ins.admin, comm: ins.comm, agent: ins.agent });
  ok(r2(ins.cost_budget) === 6400 && r2(ins.dizel_take) === 1680, 'تأمين ٢٬٠٠٠: العربية ٦٬٤٠٠ · ديزل ١٬٦٨٠', { truck: ins.cost_budget, diesel: ins.dizel_take });

  // نقلة بنسب مخصصة: نفس المحرك بنسبها
  H.ins('operations', { code: 'OP-R352', status: 'جاري التنفيذ' });
  TS.setOverride('OP-R352', { admin_fee_pct: 5, diesel_margin_pct: 7, agent_commission_pct: 2, reason: 'اتفاق خاص' }, { username: 'own1', role: 'admin' });
  const rr = TS.resolve('OP-R352');
  const c = TS.calc(10000, rr.pct, 0);
  ok(rr.source === 'trip' && r2(c.admin_fee) === 500 && r2(c.diesel_margin) === 700 && r2(c.agent_commission) === 200, 'نقلة بنسبها: إداري ٥٠٠ · عمولة ٧٠٠ · وكيل ٢٠٠', { admin: c.admin_fee, comm: c.diesel_margin, agent: c.agent_commission });
  ok(r2(c.truck_take) === 9300 && r2(c.diesel_net) === 1000, 'نقلة بنسبها: العربية ٩٬٣٠٠ · ديزل ١٬٠٠٠', { truck: c.truck_take, diesel: c.diesel_net });

  // النقلة اللي ماليهاش نسب خاصة بتاخد الافتراضي الجديد
  H.ins('operations', { code: 'OP-R352-B', status: 'جاري التنفيذ' });
  const d = TS.calc(10000, TS.resolve('OP-R352-B').pct, 0);
  ok(r2(d.truck_take) === 8000 && r2(d.diesel_net) === 2100 && r2(d.agent_commission) === 200, 'نقلة بدون تخصيص: العربية ٨٬٠٠٠ · ديزل ٢٬١٠٠ · وكيل ٢٠٠', { truck: d.truck_take, diesel: d.diesel_net, agent: d.agent_commission });

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
