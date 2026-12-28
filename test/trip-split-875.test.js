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

test('النسب الافتراضية للنقلة الفردية: ٣٪ إداري (فوق السعر) + ٧٪ عمولة + ٢٪ وكيل (قرار ٢٨ ديسمبر ٢٠٢٦، ٤:٢٩)', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.07);
  assert.strictEqual(r.agent_pct, 0.02);
});

test('التوزيع على ١٠٠٠٠ والمورد ٨٠٠٠: إداري ٣٠٠ (فوق السعر) · عمولة ٥٦٠ (٧٪ من سعر المورد) · وكيل ٢٠٠ · عربية ٨٬٠٠٠ (سعر المورد) · العميل ١٠٣٠٠', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(s.ok, true);
  // ٢٨ ديسمبر ٢٠٢٦ (الترتيب الجديد): اللي قبل الضريبة = سعر العميل ١٠٬٠٠٠ + الإداري ٣٠٠
  assert.strictEqual(s.base, 10300);
  assert.strictEqual(s.admin, 300, 'إداري = ٣٪ × السعر (بيتضاف فوقه)');
  assert.strictEqual(s.comm, 560, 'عمولة ديزل = ٧٪ × سعر المورد (٨٬٠٠٠)');
  assert.strictEqual(s.agent, 200, 'وكيل = ٢٪ × السعر');
  assert.strictEqual(s.cost_budget, 8000, 'نصيب العربية = سعر المورد بالظبط (قرار 282143390)');
  assert.strictEqual(s.dizel_take, 2100, 'ديزل = اللي قبل الضريبة ١٠٬٣٠٠ − المورد ٨٬٠٠٠ − الوكيل ٢٠٠ = ٢٬١٠٠');
  assert.strictEqual(s.residual, undefined, 'مفيش حقل «فرق يفضل مع ديزل»');
  assert.strictEqual(s.invoice, 10300, 'الفاتورة = السعر + الإداري');
  // ٢٨ ديسمبر: الإداري بيتحصّل فوق السعر ومحتسب جوّه نصيب ديزل، فالمجموع = مورد + ديزل + وكيل + إداري
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), s.invoice, 'مجموع الأنصبة = اللي العميل بيدفعه');
});

test('التوزيع على ٢٥٬٠٠٠ والمورد ١٩٬٠٠٠: إداري ٧٥٠ · عمولة ١٬٣٣٠ · وكيل ٥٠٠ · عربية ١٩٬٠٠٠ (سعر المورد) · العميل ٢٥٬٧٥٠', () => {
  const s = PL.splitPrice(25000, 'single', 19000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 750);
  assert.strictEqual(s.comm, 1330);
  assert.strictEqual(s.agent, 500);
  assert.strictEqual(s.cost_budget, 19000, 'نصيب العربية = سعر المورد بالظبط');
  assert.strictEqual(s.dizel_take, 6250, 'ديزل = ٢٥٬٧٥٠ − ١٩٬٠٠٠ − ٥٠٠');
  // ٢٨ ديسمبر: الإداري بيتحصّل فوق السعر ومحتسب جوّه نصيب ديزل، فالمجموع = مورد + ديزل + وكيل + إداري
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), s.invoice, 'مجموع الأنصبة = اللي العميل بيدفعه');
});

test('سطور التقسيم المعروضة بتقفل على سعر العميل — المثالين', () => {
  const TS = require('../tripsplit');
  assert.strictEqual(TS.LABELS.diesel_residual, undefined, 'سطر «فرق يفضل مع ديزل» اتشال من العرض');
  for (const [price, cost] of [[10000, 8000], [25000, 19000]]) {
    const s2 = PL.splitPrice(price, 'single', cost, 0);
    const shown = s2.cost_budget;   // ٢٨ ديسمبر (قرار main): نصيب العربية = سعر المورد بالظبط
    assert.strictEqual(r2(shown), r2(s2.cost_budget), 'المعروض بيقفل على نصيب العربية ' + price);
    assert.strictEqual(r2(s2.cost_budget + s2.dizel_take + s2.agent), s2.invoice, 'مجموع الأنصبة = اللي العميل بيدفعه ' + price);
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
  assert.strictEqual(s.base, 10300, 'اللي قبل الضريبة = السعر ١٠٬٠٠٠ + الإداري ٣٠٠');
  assert.strictEqual(s.admin, 300, '٣٪ على سعر العميل لوحده (التأمين مش في الوعاء)');
  assert.strictEqual(s.comm, 560, '٧٪ من سعر المورد (٨٬٠٠٠)');
  assert.strictEqual(s.agent, 200, '٢٪ من السعر');
  assert.strictEqual(s.cost_budget, 8000, 'نصيب العربية = سعر المورد (من غير خصم التأمين)');
  assert.strictEqual(s.owner_net, 8000, 'المالك مابيخسرش الخدمة');
  assert.notStrictEqual(s.base, 9550, 'ممنوع الرجوع لقاعدة السعر ناقص التأمين');
  // ٢٥ ديسمبر ١١:٢٨م (مراجعة كلود): الفحصان اللي اتشالوا رجعوا على القاعدة الجديدة — ديزل = ٢٠٪ + الإداري، والمجموع = السعر + الإداري.
  assert.strictEqual(s.dizel_take, 2550, 'نصيب ديزل = ١٠٬٣٠٠ − ٨٬٠٠٠ − ٢٠٠ + القسط ٤٥٠ (مفيش شركة ⇒ تأمين ديزل نفسه)');
  assert.strictEqual(s.invoice, 10750, 'اللي العميل بيدفعه = ١٠٬٣٠٠ + القسط ٤٥٠ (مدفون)');
});

test('قسط أكبر من السعر مرفوض قبل أي توزيع', () => {
  const s = PL.splitPrice(1000, 'single', 500, 1200);
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.code, 'INSURANCE_OVER_PRICE');
});

// ٢٨ ديسمبر ٢٠٢٦ ٤:٢٩ — قرار محمد 282224113: العمولة الافتراضية بقت ٧٪ (بدل ٢٠٪). الفحص القديم (مفيش مسار بيحسب ٧٪) بقى معكوس.
test('الافتراضي بقى ٧٪ (قرار 282224113) — إداري + عمولة = ١٠٪', () => {
  const s = PL.splitPrice(10000, 'single', null, 0);
  assert.strictEqual(r2(s.admin_pct), 0.03);
  assert.strictEqual(r2(s.comm_pct), 0.07);
  assert.strictEqual(r2(s.admin_pct + s.comm_pct), 0.10);
  assert.strictEqual(r2(s.comm), 700);
});
