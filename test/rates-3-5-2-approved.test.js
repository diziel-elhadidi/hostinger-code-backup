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
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const PL = require(path.join(ROOT, 'pricelayer'));
const TS = require(path.join(ROOT, 'tripsplit'));
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const row = (P) => {
  const s = PL.splitPrice(P, 'single', Math.round(P * 0.8 * 100) / 100, 0);
  return { invoice: r2(s.invoice), truck: r2(s.cost_budget), ins: r2(s.insurance_reserved || 0), diesel: r2(s.dizel_take), agent: r2(s.agent), admin: r2(s.admin), comm: r2(s.comm), from: s.agent_from };
};

(async () => {
  const r = PL.ratesFor('single');
  ok(r.admin_pct === 0.03 && r.comm_pct === 0.08 && r.agent_pct === 0.02, 'الافتراضي: ٣٪ إداري · ٨٪ عمولة ديزل (قرار ٣١ ديسمبر) · ٢٪ وكيل', { a: r.admin_pct, c: r.comm_pct, g: r.agent_pct });
  ok(r.agent_from === 'dizel_share', 'الوكيل بيتخصم من نصيب ديزل (مش من العربية ومش بند مستقل)', r.agent_from);

  // OWNER-NET-80 (قرار محمد ٣١ ديسمبر ٢٠٢٦): من غير سعر مورد مسجّل بتتطبق نفس النسب على السعر —
  //   المالك ٨٠٪ · تأمين ١٣٪ · وكيل ٢٪ · إداري ٣٪ فوق العميل · ديزل = الباقي.
  //   الهوية: مالك + تأمين + وكيل + ديزل = العميل + الإداري.
  const a = row(10000);
  ok(a.invoice === 10000, '١٠٬٠٠٠: العميل بيدفع ١٠٬٣٠٠ (١٠٬٠٠٠ + ٣٪ إدارية فوق السعر)', a.invoice);
  ok(a.truck === 7724, '١٠٬٠٠٠: المالك ٨٠٪ = ٨٬٠٠٠', a.truck);
  ok(r2(a.ins) === 1300, '١٠٬٠٠٠: التأمين ١٣٪ = ١٬٣٠٠', a.ins);
  ok(a.agent === 160, '١٠٬٠٠٠: الوكيل ٢٪ = ٢٠٠', a.agent);
  ok(a.diesel === 816, '١٠٬٠٠٠: ديزل = الباقي ٨٠٠', a.diesel);
  ok(r2(a.truck + a.ins + a.agent + a.diesel) === a.invoice, '١٠٬٠٠٠: الهوية بتقفل على ١٠٬٣٠٠', r2(a.truck + a.ins + a.agent + a.diesel));

  const b = row(20000);
  ok(b.invoice === 20000, '٢٠٬٠٠٠: العميل بيدفع ٢٠٬٦٠٠', b.invoice);
  ok(b.truck === 15448, '٢٠٬٠٠٠: المالك ٨٠٪ = ١٦٬٠٠٠', b.truck);
  ok(r2(b.ins) === 2600, '٢٠٬٠٠٠: التأمين ١٣٪ = ٢٬٦٠٠', b.ins);
  ok(b.agent === 320, '٢٠٬٠٠٠: الوكيل ٤٠٠', b.agent);
  ok(b.diesel === 1632, '٢٠٬٠٠٠: ديزل = الباقي ١٬٦٠٠', b.diesel);
  ok(r2(b.truck + b.ins + b.agent + b.diesel) === b.invoice, '٢٠٬٠٠٠: الهوية بتقفل على ٢٠٬٦٠٠', r2(b.truck + b.ins + b.agent + b.diesel));

  // الوكيل من نصيب ديزل مش من العربية: لو شيلنا الوكيل، العربية ما بتتغيرش وديزل تزيد
  const noAgent = PL.splitPrice(10000, 'single', 8000, 0, { admin_pct: 0.03, comm_pct: 0.07, agent_pct: 0 });
  // M-436: المالك = الباقي (T − ديزل − تأمين − وكيل) ⇒ شيل الوكيل بيرفع المالك بمقدار الوكيل ناقص فرق ديزل،
  //   والهوية بتفضل مقفولة. الخاصية القديمة («اللي بيتشال من الوكيل بيروح لديزل») مابقتش قايمة.
  ok(r2(noAgent.cost_budget - a.truck) === r2(a.agent + (a.diesel - noAgent.dizel_take)), 'شيل الوكيل: المالك بيرتفع بمقدار الوكيل ناقص فرق ديزل — والهوية مقفولة', { withAgent: a.truck, without: noAgent.cost_budget, diesel_no_agent: noAgent.dizel_take });
  ok(r2(noAgent.cost_budget + noAgent.dizel_take + 1300) === 10000, 'من غير وكيل: مالك + ديزل + تأمين = T بالقرش', { sum: r2(noAgent.cost_budget + noAgent.dizel_take + 1300) });

  // قرار محمد ٢٥ ديسمبر (٢:١٧ + ٩:٥٠م): التأمين بند مستقل على العميل — **مش بيتخصم قبل التوزيع**،
  // والوعاء = سعر النقلة زي ما هو. الفحص القديم كان بيثبت base = السعر − التأمين وده قرار ملغي.
  const ins = PL.splitPrice(10000, 'single', 8000, 500);
  // M-436: الإداري = ٣٪ × B (التأمين مش في الوعاء) · قبل الضريبة = T · والقسط المكتوب بيتخصم من سطر ديزل.
  //   بسطنا القسط لـ٥٠٠ (أقل من نصيب ديزل ٨١٦) عشان الحالة تفضل مسموحة: ديزل ٨١٦ − ٥٠٠ = ٣١٦ · مالك ٩٬٠٢٤.
  ok(r2(ins.base) === 10000 && r2(ins.admin) === 300 && r2(ins.agent) === 160, 'تأمين ٥٠٠: الإداري ٣٠٠ = ٣٪ × B (التأمين مش في الوعاء) · قبل الضريبة T ١٠٬٠٠٠ · وكيل ١٦٠', { base: ins.base, admin: ins.admin, agent: ins.agent });
  ok(r2(ins.cost_budget) === 9024 && r2(ins.dizel_take) === 316, 'تأمين ٥٠٠: المالك ٩٬٠٢٤ (الباقي) · ديزل ٣١٦ (٨١٦ − القسط)', { truck: ins.cost_budget, diesel: ins.dizel_take });
  // ممنوع نقلة بدون مكسب (قرار محمد ١ يناير ٢٠٢٧): قسط ٢٬٠٠٠ أكبر من نصيب ديزل ٨١٦ ⇒ رفض صريح مش رقم سالب.
  const insBig = PL.splitPrice(10000, 'single', 8000, 2000);
  ok(insBig.ok === false && insBig.code === 'NO_DIESEL_MARGIN', 'تأمين ٢٬٠٠٠ أكبر من نصيب ديزل ⇒ NO_DIESEL_MARGIN (مش −١٬١٨٤)', { ok: insBig.ok, code: insBig.code });

  // نقلة بنسب مخصصة: نفس المحرك بنسبها
  H.ins('operations', { code: 'OP-R352', status: 'جاري التنفيذ' });
  TS.setOverride('OP-R352', { admin_fee_pct: 5, diesel_margin_pct: 7, agent_commission_pct: 2, reason: 'اتفاق خاص بالنقلة' }, { username: 'own1', role: 'admin' });
  const rr = TS.resolve('OP-R352');
  // M-436: calc مابقتش تشتغل من غير سعر مالك — بنستخدم splitOf بسعر مالك ٨٬٠٠٠ (B = ١٠٬٠٠٠).
  const c = TS.splitOf({ code: 'OP-R352', client_price: 10000, supplier_price: 8000 }, rr);
  // ٣١ ديسمبر ٢٠٢٦ (قرار main): diesel_margin = عمولة القاعدة (النسبة × السعر) مش الباقي.
  //   النقلة دي نسبتها ٧٪ ⇒ ١٠٬٠٠٠ × ٧٪ = ٧٠٠ (كان التيست بيطلب ١٬٠٠٠ = الباقي، وده diesel_net).
  // M-436: الإداري = ٥٪ × B = ٥٠٠ · ديزل = ٧٪ × ١٠٬٠٠٠ (٧٠٠) + فرق الوكيل (٤٠) − نصيبها من الفصال (٧٪ × ٥٠٠ = ٣٥) = ٧٠٥ · وكيل ٢٪ × ٨٬٠٠٠ = ١٦٠
  ok(rr.source === 'trip' && r2(c.admin) === 500 && r2(c.dizel_take) === 705 && r2(c.agent) === 160, 'نقلة بنسبها: إداري ٥٠٠ · ديزل ٧٠٥ · وكيل ١٦٠', { admin: c.admin, diesel: c.dizel_take, agent: c.agent });
  // OWNER-NET-80: المالك ٨٠٪ من السعر (مفيش سعر مورد) · الوكيل ٢٪ · ديزل = الباقي
  // المالك = الباقي = ١٠٬٠٠٠ − ٧٠٥ − ١٬٣٠٠ تأمين − ١٦٠ = ٧٬٨٣٥ · وصافي العمولة = ديزل − الإداري = ٢٠٥
  ok(r2(c.cost_budget) === 7835 && r2(c.comm) === 205, 'نقلة بنسبها: المالك ٧٬٨٣٥ (الباقي) · صافي العمولة ٢٠٥', { truck: c.cost_budget, comm: c.comm });

  // النقلة اللي ماليهاش نسب خاصة بتاخد الافتراضي الجديد
  H.ins('operations', { code: 'OP-R352-B', status: 'جاري التنفيذ' });
  const d = TS.splitOf({ code: 'OP-R352-B', client_price: 10000, supplier_price: 8000 }, TS.resolve('OP-R352-B'));
  ok(r2(d.cost_budget) === 7724 && r2(d.dizel_take) === 816 && r2(d.agent) === 160, 'نقلة بدون تخصيص: المالك ٧٬٧٢٤ · ديزل ٨١٦ · وكيل ١٦٠ (نفس الافتراضي ٣٪/٨٪/٢٪)', { truck: d.cost_budget, diesel: d.dizel_take, agent: d.agent });

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
