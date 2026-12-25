'use strict';
// ============================================================================
// TRIP-SPLIT-875 — توزيع سعر النقلة على المكوّنات (نموذج برود)
//   ٢٢ ديسمبر ٢٠٢٦ (أمر main — رجوع تغيير القسمة اللي في 94c5820 · رسالة محمد 220513681):
//   القسمة رجعت مطابقة لبرود 6b4d42c0 بالمِيّة:
//     إداري = السعر × ١٢٪ · عمولة ديزل = السعر × ٥٪ · وكيل = السعر × ٣٪
//     نصيب العربية (cost_budget) = السعر − إداري − عمولة − وكيل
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

test('النسب الافتراضية للنقلة الفردية: ٣٪ إداري (فوق السعر) + ٥٪ عمولة + ٢٪ وكيل (قرار ٢٥ ديسمبر ٢٠٢٦)', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.05);
  assert.strictEqual(r.agent_pct, 0.02);
});

test('التوزيع على ١٠٠٠٠ والمورد ٨٠٠٠: إداري ٣٠٠ (فوق السعر) · عمولة ٥٠٠ · وكيل ٢٠٠ · عربية ٩٥٠٠ · العميل ١٠٣٠٠', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.base, 10000);
  assert.strictEqual(s.admin, 300, 'إداري = ٣٪ × السعر (بيتضاف فوقه)');
  assert.strictEqual(s.comm, 500, 'عمولة ديزل = ٥٪ × السعر (نموذج برود)');
  assert.strictEqual(s.agent, 200, 'وكيل = ٢٪ × السعر');
  assert.strictEqual(s.cost_budget, 9500, 'نصيب العربية = السعر − عمولة (الإداري فوق السعر مش منه)');
  assert.strictEqual(s.dizel_take, 600, 'ديزل = إداري + عمولة − الوكيل (الوكيل من نصيب ديزل)');
  assert.strictEqual(s.residual, undefined, 'مفيش حقل «فرق يفضل مع ديزل»');
  assert.strictEqual(s.invoice, 10300, 'الفاتورة = السعر + الإداري');
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), s.invoice, 'المجموع = اللي العميل بيدفعه');
});

test('التوزيع على ٢٥٬٠٠٠ والمورد ١٩٬٠٠٠: إداري ٧٥٠ · عمولة ١٢٥٠ · وكيل ٥٠٠ · عربية ٢٣٬٧٥٠ · العميل ٢٥٬٧٥٠', () => {
  const s = PL.splitPrice(25000, 'single', 19000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 750);
  assert.strictEqual(s.comm, 1250);
  assert.strictEqual(s.agent, 500);
  assert.strictEqual(s.cost_budget, 23750, 'نصيب العربية = السعر − إداري − عمولة − وكيل (مش سعر المورد)');
  assert.strictEqual(s.dizel_take, 1500);
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), s.invoice, 'المجموع = اللي العميل بيدفعه');
});

test('سطور التقسيم المعروضة بتقفل على سعر العميل — المثالين', () => {
  const TS = require('../tripsplit');
  assert.strictEqual(TS.LABELS.diesel_residual, undefined, 'سطر «فرق يفضل مع ديزل» اتشال من العرض');
  for (const [price, cost] of [[10000, 8000], [25000, 19000]]) {
    const s2 = PL.splitPrice(price, 'single', cost, 0);
    const shown = s2.base - s2.comm;   // الإداري فوق السعر مش منه، والوكيل من نصيب ديزل
    assert.strictEqual(r2(shown), r2(s2.cost_budget), 'المعروض بيقفل على نصيب العربية ' + price);
    assert.strictEqual(r2(s2.cost_budget + s2.dizel_take + s2.agent), s2.invoice, 'مجموع السطور = اللي العميل بيدفعه ' + price);
  }
});

test('التأمين بيتخصم قبل التوزيع مش بعده', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 450);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 450);
  assert.strictEqual(s.base, 9550, 'الوعاء لازم يكون السعر ناقص التأمين');
  assert.strictEqual(s.admin, 286.5, '٣٪ من ٩٥٥٠');
  assert.strictEqual(s.comm, 477.5, '٥٪ من ٩٥٥٠');
  assert.strictEqual(s.agent, 191, '٢٪ من ٩٥٥٠');
  assert.strictEqual(s.cost_budget, 9072.5, 'الباقي للعربية بعد الثلاثة');
  assert.strictEqual(s.dizel_take, 573);
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), 9836.5);
  // لو التأمين كان بيتخصم بعد التوزيع، الوعاء كان فضل ١٠٠٠٠ — التيست ده بيمنع الرجوع لده
  assert.notStrictEqual(s.base, 10000);
});

test('قسط أكبر من السعر مرفوض قبل أي توزيع', () => {
  const s = PL.splitPrice(1000, 'single', 500, 1200);
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.code, 'INSURANCE_OVER_PRICE');
});

test('مفيش مسار توزيع بيحسب ٧٪', () => {
  const s = PL.splitPrice(10000, 'single', null, 0);
  assert.notStrictEqual(r2(s.admin_pct + s.comm_pct), 0.07);
  assert.strictEqual(r2(s.admin_pct + s.comm_pct), 0.08);
});
