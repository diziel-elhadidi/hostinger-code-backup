'use strict';
// ============================================================================
// test/rates-3-5-2-approved.test.js
// ---------------------------------------------------------------------------
// ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main — الترتيب الجديد): البداية سعر العميل المتفق ← الإداري ٣٪ على سعر
//   العميل لوحده ← اللي قبل الضريبة = السعر + الإداري ← التقسيم منه (المورد سعره · الوكيل عمولته على
//   السعر المتفق · ديزل الباقي) ← التأمين مابيدخلش أي وعاء ومابيتضافش كسطر.
//   الأرقام تحت متحدّثة على الترتيب ده (كانت على القديم: admin على السعر + التأمين).
// ---------------------------------------------------------------------------
// ⚠️ ٢٥ ديسمبر ٢٠٢٦ ٢:١٧: جدول ٣/٥/٢ (رسالة 250146681) **اتلغى**.
// 🔄 ٢٨ ديسمبر ٢٠٢٦ ٤:٢٩ (قرار 282224113): الافتراضي بقى عمولة **٧٪** بدل ٢٠٪ (النسبة المكتوبة على النقلة لو موجودة).
//   إداري ٣٪ **فوق سعر العميل** · عمولة ديزل ٧٪ بتتخصم من السعر والباقي للعربية ·
//   عمولة الوكيل ٢٪ بتتخصم من **نصيب ديزل**.
//
// المثال المعتمد بأرقام الـ٧٪:
//   ١٠٬٠٠٠ → العميل ١٠٬٣٠٠ · العربية ٩٬٣٠٠ · ديزل ٨٠٠ · الوكيل ٢٠٠
//   ٢٠٬٠٠٠ → العميل ٢٠٬٦٠٠ · العربية ١٨٬٦٠٠ · ديزل ١٬٦٠٠ · الوكيل ٤٠٠
// (الملف محتفظ باسمه للتاريخ؛ التيست الأساسي للقرار بقى test/agent-comm-20pct-1225.test.js)
//
//   node test/rates-3-5-2-approved.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('rates352');
// ٣١ ديسمبر ٢٠٢٦ (تصحيح فيكستشر — بتفويض main): التيست بيقيس احتياطي تأمين ١٣٪، والاحتياطي بقى
// متقيّد بمفتاح settings.insurance_premium (الافتراضي off). السطر ده بيفتح المفتاح بس — مفيش منطق
// ومفيش توقع رقمي اتغيّر.
try { require('../db').setSetting('insurance_premium', 'on'); } catch (e) { }
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const PL = require(path.join(ROOT, 'pricelayer'));
const TS = require(path.join(ROOT, 'tripsplit'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const row = (P) => {
  const s = PL.splitPrice(P, 'single', null, 0);
  return { invoice: r2(s.invoice), truck: r2(s.cost_budget), ins: r2(s.insurance_reserved || 0), diesel: r2(s.dizel_take), agent: r2(s.agent), admin: r2(s.admin), comm: r2(s.comm), from: s.agent_from };
};

(async () => {
  const r = PL.ratesFor('single');
  ok(r.admin_pct === 0.03 && r.comm_pct === 0.07 && r.agent_pct === 0.02, 'الافتراضي: ٣٪ إداري · ٧٪ عمولة ديزل · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
  ok(r.agent_from === 'dizel_share', 'الوكيل بيتخصم من نصيب ديزل (مش من العربية ومش بند مستقل)', r.agent_from);

  // OWNER-NET-80 (قرار محمد ٣١ ديسمبر ٢٠٢٦): من غير سعر مورد مسجّل بتتطبق نفس النسب على السعر —
  //   المالك ٨٠٪ · تأمين ١٣٪ · وكيل ٢٪ · إداري ٣٪ فوق العميل · ديزل = الباقي.
  //   الهوية: مالك + تأمين + وكيل + ديزل = العميل + الإداري.
  const a = row(10000);
  ok(a.invoice === 10300, '١٠٬٠٠٠: العميل بيدفع ١٠٬٣٠٠ (١٠٬٠٠٠ + ٣٪ إدارية فوق السعر)', a.invoice);
  ok(a.truck === 8000, '١٠٬٠٠٠: المالك ٨٠٪ = ٨٬٠٠٠', a.truck);
  ok(r2(a.ins) === 1300, '١٠٬٠٠٠: التأمين ١٣٪ = ١٬٣٠٠', a.ins);
  ok(a.agent === 200, '١٠٬٠٠٠: الوكيل ٢٪ = ٢٠٠', a.agent);
  ok(a.diesel === 800, '١٠٬٠٠٠: ديزل = الباقي ٨٠٠', a.diesel);
  ok(r2(a.truck + a.ins + a.agent + a.diesel) === a.invoice, '١٠٬٠٠٠: الهوية بتقفل على ١٠٬٣٠٠', r2(a.truck + a.ins + a.agent + a.diesel));

  const b = row(20000);
  ok(b.invoice === 20600, '٢٠٬٠٠٠: العميل بيدفع ٢٠٬٦٠٠', b.invoice);
  ok(b.truck === 16000, '٢٠٬٠٠٠: المالك ٨٠٪ = ١٦٬٠٠٠', b.truck);
  ok(r2(b.ins) === 2600, '٢٠٬٠٠٠: التأمين ١٣٪ = ٢٬٦٠٠', b.ins);
  ok(b.agent === 400, '٢٠٬٠٠٠: الوكيل ٤٠٠', b.agent);
  ok(b.diesel === 1600, '٢٠٬٠٠٠: ديزل = الباقي ١٬٦٠٠', b.diesel);
  ok(r2(b.truck + b.ins + b.agent + b.diesel) === b.invoice, '٢٠٬٠٠٠: الهوية بتقفل على ٢٠٬٦٠٠', r2(b.truck + b.ins + b.agent + b.diesel));

  // الوكيل من نصيب ديزل مش من العربية: لو شيلنا الوكيل، العربية ما بتتغيرش وديزل تزيد
  const noAgent = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.03, comm_pct: 0.07, agent_pct: 0 });
  ok(r2(noAgent.cost_budget) === r2(a.truck), 'شيل عمولة الوكيل مابيغيّرش اللي العربية بتاخده (مش بتتخصم منها)', { withAgent: a.truck, without: noAgent.cost_budget });
  ok(r2(noAgent.dizel_take) === r2(a.diesel + a.agent), 'اللي اتشال من الوكيل بيروح لنصيب ديزل', { diesel_no_agent: noAgent.dizel_take, diesel: a.diesel, agent: a.agent });

  // قرار محمد ٢٥ ديسمبر (٢:١٧ + ٩:٥٠م): التأمين بند مستقل على العميل — **مش بيتخصم قبل التوزيع**،
  // والوعاء = سعر النقلة زي ما هو. الفحص القديم كان بيثبت base = السعر − التأمين وده قرار ملغي.
  const ins = PL.splitPrice(10000, 'single', null, 2000);
  ok(r2(ins.base) === 10300 && r2(ins.admin) === 300 && r2(ins.comm) === 100 && r2(ins.agent) === 200, 'تأمين ٢٬٠٠٠: الإداري ٣٠٠ على سعر العميل (التأمين مش في الوعاء) · اللي قبل الضريبة ١٠٬٣٠٠ · عمولة ٧٠٠ · وكيل ٢٠٠', { base: ins.base, admin: ins.admin, comm: ins.comm, agent: ins.agent });
  ok(r2(ins.cost_budget) === 8000 && r2(ins.dizel_take) === 100 && r2(ins.invoice) === 10300, 'تأمين ٢٬٠٠٠ (مفيش شركة ⇒ القسط على حساب المالك): المالك ٧٬٣٠٠ · ديزل ٨٠٠ · العميل ١٠٬٣٠٠ · ديزل ٢٬٥٠٠ (٥٠٠ + القسط) · العميل ١٢٬٣٠٠', { truck: ins.cost_budget, diesel: ins.dizel_take, inv: ins.invoice });

  // نقلة بنسب مخصصة: نفس المحرك بنسبها
  H.ins('operations', { code: 'OP-R352', status: 'جاري التنفيذ' });
  TS.setOverride('OP-R352', { admin_fee_pct: 5, diesel_margin_pct: 7, agent_commission_pct: 2, reason: 'اتفاق خاص بالنقلة' }, { username: 'own1', role: 'admin' });
  const rr = TS.resolve('OP-R352');
  const c = TS.calc(10000, rr.pct, 0);
  ok(rr.source === 'trip' && r2(c.admin_fee) === 500 && r2(c.diesel_margin) === 1000 && r2(c.agent_commission) === 200, 'نقلة بنسبها: إداري ٥٠٠ · عمولة ٧٠٠ · وكيل ٢٠٠', { admin: c.admin_fee, comm: c.diesel_margin, agent: c.agent_commission });
  // OWNER-NET-80: المالك ٨٠٪ من السعر (مفيش سعر مورد) · الوكيل ٢٪ · ديزل = الباقي
  ok(r2(c.truck_take) === 8000 && r2(c.diesel_net) === 1000, 'نقلة بنسبها: المالك ٨٬٠٠٠ · ديزل ١٬٠٠٠ (١٠٬٥٠٠ − ٨٬٠٠٠ − ٥٠٠ إداري − ٢٠٠ وكيل)', { truck: c.truck_take, diesel: c.diesel_net });

  // النقلة اللي ماليهاش نسب خاصة بتاخد الافتراضي الجديد
  H.ins('operations', { code: 'OP-R352-B', status: 'جاري التنفيذ' });
  const d = TS.calc(10000, TS.resolve('OP-R352-B').pct, 0);
  ok(r2(d.truck_take) === 8000 && r2(d.diesel_net) === 800 && r2(d.agent_commission) === 200, 'نقلة بدون تخصيص: المالك ٨٬٠٠٠ · ديزل ٨٠٠ · وكيل ٢٠٠', { truck: d.truck_take, diesel: d.diesel_net, agent: d.agent_commission });

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
