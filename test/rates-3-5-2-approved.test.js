'use strict';
// ============================================================================
// test/rates-3-5-2-approved.test.js  (الاسم للتاريخ فقط — المضمون بقى نموذج ٣١ ديسمبر ٢٠٢٦)
// ---------------------------------------------------------------------------
// قرار محمد ٣١ ديسمبر ٢٠٢٦ (318119615 · 318126418) — المنشور على برود 1476f38209:
//   سعر العربية المسجّل = إجمالي · المالك بياخد السعر − ٢٠٪ (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through).
//   التأمين والعمولة بيتحسبوا على **سعر العربية (سعر المالك)** مش على سعر العميل.
//   الإداري نسبة فوق سعر العميل · الوكيل ٢٪ من سعر العربية · ديزل = الباقي.
//   النسبتين قابلين للتعديل لكل نقلة، ومجموعهم ≥ ١٠٠٪ مرفوض OWNER_CUT_OVER_100.
//
// المرجع الموثّق (تحقق فعلي على برود 1476f38209):
//   أ) عربية ١٠٠٬٠٠٠ · عميل ١٠٠٬٠٠٠ · إداري ٠ · وكيل ٠ ⇒ مالك ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · ديزل ٧٬٠٠٠
//   ب) نفس العربية بافتراضيات التطبيق (markup ٢٠٪ ⇒ عميل ١٢٠٬٠٠٠ · إداري ٣٪ · وكيل ٢٪)
//      ⇒ مالك ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ٢٬٠٠٠ · إداري ٣٬٦٠٠ · ديزل ٢٨٬٦٠٠
//   ج) تجاوز النقلة: تأمين ١٠٪ ⇒ مالك ٨٣٬٠٠٠ · تأمين ١٠٬٠٠٠ · ديزل ٧٬٠٠٠
//   د) تأمين ٩٥٪ + عمولة ٧٪ ⇒ مرفوض OWNER_CUT_OVER_100
//
//   node test/rates-3-5-2-approved.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('rates31dec');
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const PL = require(path.join(ROOT, 'pricelayer'));
const D = H.D;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
// سيناريو «إداري ٠» من الإعدادات زي ما الأدمن بيعمله (settings.admin_fee_pct)
const ADMIN_OFF = () => { D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct','0')").run(); D.bump(); };

(async () => {
  // أ) عربية ١٠٠٬٠٠٠ · عميل ١٠٠٬٠٠٠ · مفيش إداري
  ADMIN_OFF();
  const a = PL.splitPrice(100000, 'single', 100000, 0, null, { operation: 'OP-A' });
  ok('أ) المالك = ١٠٠٬٠٠٠ − ٢٠٪ = ٨٠٬٠٠٠', r2(a.owner_net) === 80000, a.owner_net);
  ok('أ) التأمين المحجوز ١٣٪ × ١٠٠٬٠٠٠ = ١٣٬٠٠٠', r2(a.insurance_reserved) === 13000, a.insurance_reserved);
  ok('أ) نصيب ديزل الكلي = ٧٬٠٠٠ (الباقي + عمولة الوكيل)', r2(a.dizel_take + a.agent) === 7000, { diesel: a.dizel_take, agent: a.agent });
  ok('أ) العميل بيدفع ١٠٠٬٠٠٠ (مفيش إداري)', r2(a.invoice) === 100000, a.invoice);

  // ب) نفس العربية بافتراضيات التطبيق: markup ٢٠٪ ⇒ عميل ١٢٠٬٠٠٠ · إداري ٣٪ · وكيل ٢٪
  D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('admin_fee_pct','0.03')").run(); D.bump();
  const b = PL.splitPrice(120000, 'single', 100000, 0, null, { operation: 'OP-B' });
  ok('ب) المالك ٨٠٬٠٠٠ (السعر − ٢٠٪ من سعر العربية مش العميل)', r2(b.owner_net) === 80000, b.owner_net);
  ok('ب) التأمين ١٣٬٠٠٠ (١٣٪ × ١٠٠٬٠٠٠ مش ١٥٬٦٠٠)', r2(b.insurance_reserved) === 13000, b.insurance_reserved);
  ok('ب) الوكيل ٢٬٠٠٠ (٢٪ × ١٠٠٬٠٠٠)', r2(b.agent) === 2000, b.agent);
  ok('ب) الإداري ٣٬٦٠٠ (٣٪ فوق سعر العميل ١٢٠٬٠٠٠)', r2(b.admin) === 3600, b.admin);
  ok('ب) ديزل ٢٨٬٦٠٠ = ١٢٣٬٦٠٠ − ٨٠٬٠٠٠ − ١٣٬٠٠٠ − ٢٬٠٠٠', r2(b.dizel_take) === 28600, b.dizel_take);
  ok('ب) العميل بيدفع ١٢٣٬٦٠٠', r2(b.invoice) === 123600, b.invoice);

  // ج) تجاوز النقلة: تأمين ١٠٪ بدل ١٣٪ ⇒ المالك بياخد ٨٣٪
  ADMIN_OFF();
  const c = PL.splitPrice(100000, 'single', 100000, 0, null, { operation: 'OP-C', insurancePct: 0.10 });
  ok('ج) تجاوز تأمين ١٠٪: المالك ٨٣٬٠٠٠', r2(c.owner_net) === 83000, c.owner_net);
  ok('ج) تجاوز تأمين ١٠٪: التأمين ١٠٬٠٠٠', r2(c.insurance_reserved) === 10000, c.insurance_reserved);
  ok('ج) تجاوز تأمين ١٠٪: نصيب ديزل الكلي ٧٬٠٠٠', r2(c.dizel_take + c.agent) === 7000, { diesel: c.dizel_take, agent: c.agent });

  // د) مجموع النسب ≥ ١٠٠٪ مرفوض
  const d = PL.splitPrice(100000, 'single', 100000, 0, null, { operation: 'OP-D', insurancePct: 0.95 });
  ok('د) تأمين ٩٥٪ + عمولة ٧٪ ⇒ مرفوض', d.ok === false, { ok: d.ok, code: d.code });
  ok('د) كود الرفض OWNER_CUT_OVER_100', d.code === 'OWNER_CUT_OVER_100', d.code);

  // هـ) قاعدة الحساب: التأمين على سعر العربية — لو سعر العربية ٨٠٬٠٠٠ التأمين ١٠٬٤٠٠ والمالك ٦٤٬٠٠٠
  const e = PL.splitPrice(100000, 'single', 80000, 0, null, { operation: 'OP-E' });
  ok('هـ) سعر عربية ٨٠٬٠٠٠ ⇒ تأمين ١٠٬٤٠٠ (١٣٪ منها)', r2(e.insurance_reserved) === 10400, e.insurance_reserved);
  ok('هـ) سعر عربية ٨٠٬٠٠٠ ⇒ مالك ٦٤٬٠٠٠', r2(e.owner_net) === 64000, e.owner_net);

  // و) القسمة بتقفل: المالك + التأمين + الوكيل + ديزل = العميل + الإداري
  const f = PL.splitPrice(120000, 'single', 100000, 0, null, { operation: 'OP-F' });
  ok('و) المالك + التأمين + الوكيل + ديزل = اللي العميل بيدفعه', r2(f.owner_net + f.insurance_reserved + f.agent + f.dizel_take) === r2(f.invoice), { sum: r2(f.owner_net + f.insurance_reserved + f.agent + f.dizel_take), invoice: r2(f.invoice) });

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
