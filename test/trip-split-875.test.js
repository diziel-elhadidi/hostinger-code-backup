'use strict';
// ============================================================================
// TRIP-SPLIT-875 — توزيع سعر النقلة على المكوّنات (الافتراضي الجديد)
//   ٢٢ ديسمبر ٢٠٢٦ (قرار محمد 220855224 — عبر main): الافتراضي إداري ٣٪ · عمولة ٥٪ · وكيل ٣٪.
//   كوميت f4e7eb7c (٢١ ديسمبر) كان غيّرها لـ١٢٪/٥٪ من غير قراره — رجعنا لقراره.
//   القسمة (نموذج برود 6b4d42c0): إداري = السعر × النسبة · عمولة = السعر × النسبة · وكيل = السعر × النسبة
//   نصيب العربية (cost_budget) = السعر − إداري − عمولة − وكيل. التأمين بيتخصم قبل التوزيع.
//   الأرقام على بيئة نضيفة (بذرة الإعدادات = قراره):
//     10,000/8,000  → إداري 300 · عمولة 500 · وكيل 300 · عربية 8,900
//     25,000/19,000 → إداري 750 · عمولة 1,250 · وكيل 750 · عربية 22,250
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

test('النسب الافتراضية للنقلة الفردية: ٣٪ إداري + ٥٪ عمولة + ٣٪ وكيل', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.05);
  assert.strictEqual(r.agent_pct, 0.03);
  assert.strictEqual(r.source, 'settings', 'النسب بتيجي من الإعدادات المخزَّنة');
});

test('التوزيع على ١٠٠٠٠ والمورد ٨٠٠٠: إداري ٣٠٠ · عمولة ٥٠٠ · وكيل ٣٠٠ · عربية ٨٩٠٠', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.base, 10000);
  assert.strictEqual(s.admin, 300, 'إداري = ٣٪ × السعر');
  assert.strictEqual(s.comm, 500, 'عمولة ديزل = ٥٪ × السعر');
  assert.strictEqual(s.agent, 300, 'وكيل = ٣٪ × السعر');
  assert.strictEqual(s.cost_budget, 8900, 'نصيب العربية = السعر − إداري − عمولة − وكيل');
  assert.strictEqual(s.dizel_take, 800, 'ديزل = إداري + عمولة');
  assert.strictEqual(s.residual, undefined, 'مفيش حقل «فرق يفضل مع ديزل»');
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), 10000, 'المجموع = سعر العميل');
});

test('التوزيع على ٢٥٬٠٠٠ والمورد ١٩٬٠٠٠: إداري ٧٥٠ · عمولة ١٬٢٥٠ · وكيل ٧٥٠ · عربية ٢٢٬٢٥٠', () => {
  const s = PL.splitPrice(25000, 'single', 19000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 750);
  assert.strictEqual(s.comm, 1250);
  assert.strictEqual(s.agent, 750);
  assert.strictEqual(s.cost_budget, 22250);
  assert.strictEqual(s.dizel_take, 2000);
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), 25000, 'المجموع = سعر العميل');
});

test('سطور التقسيم المعروضة بتقفل على سعر العميل — المثالين', () => {
  const TS = require('../tripsplit');
  assert.strictEqual(TS.LABELS.diesel_residual, undefined, 'سطر «فرق يفضل مع ديزل» اتشال من العرض');
  for (const [price, cost] of [[10000, 8000], [25000, 19000]]) {
    const s2 = PL.splitPrice(price, 'single', cost, 0);
    const shown = s2.base - s2.admin - s2.comm - s2.agent;
    assert.strictEqual(r2(shown), r2(s2.cost_budget), 'المعروض بيقفل على نصيب العربية ' + price);
    assert.strictEqual(r2(s2.cost_budget + s2.admin + s2.comm + s2.agent), price, 'مجموع السطور = سعر العميل ' + price);
  }
});

test('التأمين بيتخصم قبل التوزيع مش بعده', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 450);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 450);
  assert.strictEqual(s.base, 9550, 'الوعاء لازم يكون السعر ناقص التأمين');
  assert.strictEqual(s.admin, 286.5, '٣٪ من ٩٥٥٠');
  assert.strictEqual(s.comm, 477.5, '٥٪ من ٩٥٥٠');
  assert.strictEqual(s.agent, 286.5, '٣٪ من ٩٥٥٠');
  assert.strictEqual(s.cost_budget, 8499.5, 'الباقي للعربية بعد الثلاثة');
  assert.strictEqual(s.dizel_take, 764, 'ديزل = إداري ٢٨٦٫٥ + عمولة ٤٧٧٫٥');
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), 9550);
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
  assert.strictEqual(r2(s.admin_pct + s.comm_pct), 0.08, 'إداري ٣٪ + عمولة ٥٪');
});
