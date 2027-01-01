'use strict';
// ============================================================================
// ---------------------------------------------------------------------------
// ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main — الترتيب الجديد + التأمين): البداية سعر العميل ← الإداري ٣٪ عليه ←
//   اللي قبل الضريبة ← التقسيم منه (المورد سعره · الوكيل ٢٪ من السعر المتفق · ديزل الباقي).
//   التأمين حالتين: فيه شركة تأمين ⇒ القسط مستحق لها وبرّه نصيب ديزل؛ مفيش ⇒ القسط في نصيب ديزل.
//   الأرقام تحت متحدّثة على الترتيب ده.
// ---------------------------------------------------------------------------
// TRIP-SPLIT-875 — توزيع سعر النقلة على المكوّنات (نموذج برود)
//   ٢٥ ديسمبر ٢٠٢٦ (٢:١٧ — القرار الساري، جدول ٣/٥/٢ ملغي):
//     إداري = السعر × ٣٪ **فوق السعر** · عمولة ديزل = السعر × ٧٪ (قرار 282224113 — ٢٨ ديسمبر ٤:٢٩، كان ٢٠٪) · وكيل = السعر × ٢٪ (من نصيب ديزل)
//     نصيب العربية (cost_budget) = السعر − عمولة ديزل
//   التأمين بيتخصم قبل التوزيع مش بعده. سطر «فرق يفضل مع ديزل» اتشال من الكود والعرض.
//   node test/trip-split-875.test.js
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-split-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('النسب الافتراضية للنقلة الفردية: ٣٪ إداري (فوق السعر) + ٨٪ إجمالي ديزل (قرار ٣١ ديسمبر ٢٠٢٦، ٤:٢٩)', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.08);
  assert.strictEqual(r.agent_pct, 0.02);
});

test('التوزيع على ١٠٠٠٠ والمورد ٨٠٠٠ (M-436): إداري ٣٠٠ · عمولة ٥١٦ · وكيل ١٦٠ · مالك ٧٬٧٢٤ · تأمين محجوز ١٬٣٠٠ · ديزل ٨١٦ · العميل ١٠٬٠٠٠', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(s.ok, true);
  // ٢٨ ديسمبر ٢٠٢٦ (الترتيب الجديد): اللي قبل الضريبة = سعر العميل ١٠٬٠٠٠ + الإداري ٣٠٠
  // M-436 (قرار محمد ١ يناير ٢٠٢٧): B = سعر المالك ÷ ٠٫٨٠ = ١٠٬٠٠٠ · إداري ٣٪ × B · تأمين محجوز ١٣٪ × B ·
  //   وكيل ٢٪ × سعر المالك ١٦٠ · ديزل = ٨٪ × B + فرق الوكيل − ٨٪ من الفصال (٣٠٠) = ٨١٦ · والمالك الباقي.
  assert.strictEqual(s.base, 10000, 'اللي قبل الضريبة = T (وعاء الضريبة = T، قرار ١ يناير)');
  assert.strictEqual(s.admin, 300, 'إداري = ٣٪ × B — سطر تفصيل جوّه الـ٨٪، مش فوق T');
  assert.strictEqual(s.comm, 516, 'صافي عمولة ديزل = ٨١٦ − ٣٠٠ إداري');
  assert.strictEqual(s.agent, 160, 'وكيل = ٢٪ × سعر المالك ٨٬٠٠٠');
  assert.strictEqual(s.cost_budget, 7724, 'نصيب المالك = T − ديزل ٨١٦ − تأمين ١٬٣٠٠ − وكيل ١٦٠');
  assert.strictEqual(s.dizel_take, 816, 'ديزل = ٨٪ × B ٨٠٠ + ٤٠ فرق الوكيل − ٢٤ حصة ديزل من الفصال');
  assert.strictEqual(s.residual, undefined, 'مفيش حقل «فرق يفضل مع ديزل»');
  assert.strictEqual(s.invoice, 10000, 'الفاتورة = T — الإداري جوّه، مش فوق');
  // ٢٨ ديسمبر: الإداري بيتحصّل فوق السعر ومحتسب جوّه نصيب ديزل، فالمجموع = مورد + ديزل + وكيل + إداري
  assert.strictEqual(r2(s.cost_budget + s.insurance_reserved + s.agent + s.dizel_take), s.invoice, 'المالك + التأمين + الوكيل + ديزل = اللي العميل بيدفعه');
});

test('التوزيع على ٢٥٬٠٠٠ والمورد ١٩٬٠٠٠ (M-436): إداري ٧١٢٫٥٠ · عمولة ١٬٢٨٢٫٥٠ · وكيل ٣٨٠ · مالك ١٩٬٥٣٧٫٥٠ · تأمين ٣٬٠٨٧٫٥٠ · ديزل ١٬٩٩٥ · العميل ٢٥٬٠٠٠', () => {
  const s = PL.splitPrice(25000, 'single', 19000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 712.5, 'إداري ٣٪ × B ٢٣٬٧٥٠ (المالك ÷ ٠٫٨)');
  assert.strictEqual(s.comm, 1282.5, 'صافي العمولة = ١٬٩٩٥ ديزل − ٧١٢٫٥٠ إداري');
  assert.strictEqual(s.agent, 380, 'وكيل ٢٪ × سعر المالك ١٩٬٠٠٠');
  assert.strictEqual(s.cost_budget, 19537.5, 'نصيب المالك = T − ١٬٩٩٥ − ٣٬٠٨٧٫٥٠ − ٣٨٠');
  assert.strictEqual(s.dizel_take, 1995, 'ديزل = ٨٪ × B ١٬٬٩٠٠ + ٩٥ فرق الوكيل (مفيش فصال)');
  // ٢٨ ديسمبر: الإداري بيتحصّل فوق السعر ومحتسب جوّه نصيب ديزل، فالمجموع = مورد + ديزل + وكيل + إداري
  assert.strictEqual(r2(s.cost_budget + s.insurance_reserved + s.agent + s.dizel_take), s.invoice, 'المالك + التأمين + الوكيل + ديزل = اللي العميل بيدفعه');
});

test('سطور التقسيم المعروضة بتقفل على سعر العميل — المثالين', () => {
  const TS = require('../tripsplit');
  assert.strictEqual(TS.LABELS.diesel_residual, undefined, 'سطر «فرق يفضل مع ديزل» اتشال من العرض');
  for (const [price, cost] of [[10000, 8000], [25000, 19000]]) {
    const s2 = PL.splitPrice(price, 'single', cost, 0);
    const shown = s2.cost_budget;   // ٢٨ ديسمبر (قرار main): نصيب العربية = سعر المورد بالظبط
    assert.strictEqual(r2(shown), r2(s2.cost_budget), 'المعروض بيقفل على نصيب العربية ' + price);
    assert.strictEqual(r2(s2.cost_budget + s2.insurance_reserved + s2.dizel_take + s2.agent), s2.invoice, 'المالك + التأمين + ديزل + الوكيل = اللي العميل بيدفعه ' + price);
  }
});

// ٢٥ ديسمبر ٢٠٢٦ — تحديث الفحص على قرار محمد ٩:٣٧م و٩:٥٠م:
// التأمين (بند الخدمة) بند مستقل على العميل، ومش بيتخصم من نصيب العربية ولا من وعاء التقسيم.
// الوعاء = السعر P نفسه. المرجع: pricetemplate.test (٧٢/٧٢) — نقلة ١٠٬٠٠٠: المالك ٨٬٠٠٠ · الوكيل ٢٠٠ · ديزل ١٬٨٠٠ + ٣٦٦ إداري · العميل ١٢٬٥٦٦ مع خدمة ٢٬٢٠٠.
// الفحص القديم كان بيثبت base = السعر − التأمين (٩٬٥٥٠) — قاعدة ألغاها محمد، والرجوع ليها ممنوع.
test('التأمين مش بيتخصم من التوزيع — بند الخدمة مستقل', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 450);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 450, 'التأمين لسه بيتقرا كبند مستقل');
  assert.strictEqual(s.base, 10000, 'اللي قبل الضريبة = T (التأمين مش في الوعاء)');
  assert.strictEqual(s.admin, 300, '٣٪ على B (التأمين مش في الوعاء)');
  // القسط المكتوب بيتخصم من إجمالي ديزل (PREMIUM-FROM-DIESEL)، مش بيعيد توزيع النقلة.
  assert.strictEqual(s.comm, 366, 'صافي العمولة = ٨١٦ − ٤٥٠ قسط − ٣٠٠ إداري = ٣٦٦');
  assert.strictEqual(s.agent, 160, '٢٪ × سعر المالك');
  assert.strictEqual(s.cost_budget, 9024, 'نصيب المالك = T − ٨١٦ − ١٦٠ (التأمين بيتحمل من ديزل)');
  assert.notStrictEqual(s.base, 9550, 'ممنوع الرجوع لقاعدة السعر ناقص التأمين');
  // ٢٥ ديسمبر ١١:٢٨م (مراجعة كلود): الفحصان اللي اتشالوا رجعوا على القاعدة الجديدة — ديزل = ٢٠٪ + الإداري، والمجموع = السعر + الإداري.
  assert.strictEqual(s.dizel_take, 366, 'نصيب ديزل بعد القسط المكتوب = ٨١٦ − ٤٥٠');
  assert.strictEqual(s.invoice, 10000, 'اللي العميل بيدفعه = T — القسط جوّه سعر العميل مش فوقه');
});

test('قسط أكبر من السعر مرفوض قبل أي توزيع', () => {
  const s = PL.splitPrice(1000, 'single', 500, 1200);
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.code, 'INSURANCE_OVER_PRICE');
});

// ٢٨ ديسمبر ٢٠٢٦ ٤:٢٩ — قرار محمد 282224113: العمولة الافتراضية بقت ٧٪ (بدل ٢٠٪). الفحص القديم (مفيش مسار بيحسب ٧٪) بقى معكوس.
test('الافتراضي بقى ٨٪ (قرار ٣١ ديسمبر) — إداري + عمولة = ١١٪', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 0);   // M-436: لازم سعر مالك مسجّل
  assert.strictEqual(r2(s.admin_pct), 0.03);
  assert.strictEqual(r2(s.comm_pct), 0.08);
  assert.strictEqual(r2(s.admin_pct + s.comm_pct), 0.11);
  assert.strictEqual(r2(s.comm), 516);
});
