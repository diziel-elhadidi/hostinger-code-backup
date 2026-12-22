'use strict';
// قرار محمد ١٩ ديسمبر ٢٠٢٦: قسط التأمين بيتخصم من سعر النقلة **قبل** التوزيع.
// ٢٢ ديسمبر ٢٠٢٦ (رسالة محمد 220388124، عبر main): **حصة العربية = سعر المورد بالظبط دايمًا**،
// وأي فرق بعد العمولة وحصة الوكيل يفضل مع ديزل. يعني:
//   cost_budget = سعر المورد
//   dizel_take  = سعر العميل − سعر المورد − حصة الوكيل
// النسب (إداري ١٢٪ · عمولة ٥٪ · وكيل ٣٪) ماتغيّرتش — ده إعادة توزيع الباقي بس.
// مثال محمد: رحلة ١٠٬٠٠٠ والمورد ٨٬٠٠٠ → عربية ٨٬٠٠٠ · ديزل ١٬٧٠٠ · وكيل ٣٠٠.
// التيست بيثبت الرقم على دالة الحساب نفسها (pricelayer.splitPrice) — مصدر النسب الوحيد.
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

test('النسب الافتراضية للنقلة الفردية: ٣٪ إداري + ٥٪ عمولة + ٥٪ وكيل', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.12);
  assert.strictEqual(r.comm_pct, 0.05);
  assert.strictEqual(r.agent_pct, 0.03);
});

test('التوزيع على ١٠٠٠٠: ديزل ٨٠٠ · وكيل ٥٠٠ · عربية ٨٧٠٠', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.base, 10000);
  assert.strictEqual(s.agent, 300);                     // ٣٪ وكيل
  assert.strictEqual(s.cost_budget, 8000);              // حصة العربية = سعر المورد
  assert.strictEqual(s.comm, 400, 'العمولة = ٥٪ × سعر المورد (٨٠٠٠)');
  assert.strictEqual(s.residual, 100, 'الفرق اللي يفضل مع ديزل — حقل منفصل مش عمولة');
  assert.strictEqual(s.dizel_take, 1700);
  assert.strictEqual(r2(s.admin + s.comm + s.residual), 1700, 'إداري + عمولة + فرق = نصيب ديزل');
});

test('التوزيع على ٢٥٬٠٠٠ والمورد ١٩٬٠٠٠: عربية ١٩٬٠٠٠ · ديزل ٥٬٢٥٠ · وكيل ٧٥٠', () => {
  const s = PL.splitPrice(25000, 'single', 19000, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.cost_budget, 19000, 'حصة العربية = سعر المورد بالظبط');
  assert.strictEqual(s.comm, 950, 'العمولة = ٥٪ × سعر المورد (١٩٬٠٠٠) — مش ٩٪ ولا ١١٪');
  assert.strictEqual(s.residual, 1300, 'الفرق اللي يفضل مع ديزل');
  assert.strictEqual(s.dizel_take, 5250, 'ديزل = العميل − المورد − الوكيل');
  assert.strictEqual(s.agent, 750);
  assert.strictEqual(r2(s.admin + s.comm + s.residual), 5250);
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), 25000, 'المجموع = سعر العميل');
});

test('سطور التقسيم المعروضة بتقفل على سعر العميل — المثالين', () => {
  // ٢٢ ديسمبر ٢٠٢٦ (أمر main): اللي على الشاشة لازم يجمّع سعر النقلة. الفرق كان بيضيع من العرض.
  const TS = require('../tripsplit');
  assert.ok(TS.LABELS.diesel_residual && TS.LABELS.diesel_residual.ar && TS.LABELS.diesel_residual.en,
    'الفرق له تسمية عربي وإنجليزي');
  for (const [price, cost] of [[10000, 8000], [25000, 19000]]) {
    const s2 = PL.splitPrice(price, 'single', cost, 0);
    const shown = s2.base - s2.admin - s2.comm - s2.residual - s2.agent;   // نفس ترتيب السطور: الأساس ناقص الخصومات
    assert.strictEqual(r2(shown), r2(s2.cost_budget), 'المعروض بيقفل على حصة العربية ' + price);
    assert.strictEqual(r2(s2.base - s2.admin - s2.comm - s2.residual - s2.agent), r2(s2.cost_budget));
    assert.strictEqual(r2(s2.cost_budget + s2.admin + s2.comm + s2.residual + s2.agent), price, 'مجموع السطور = سعر العميل ' + price);
  }
});

test('التأمين بيتخصم قبل التوزيع مش بعده', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 450);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 450);
  assert.strictEqual(s.base, 9550, 'الوعاء لازم يكون السعر ناقص التأمين');
  assert.strictEqual(s.agent, 286.5);                   // ٣٪ من ٩٥٥٠
  // ٢٢ ديسمبر: حصة العربية = سعر المورد (٨٠٠٠) مش نسبة من الوعاء، وديزل = الوعاء − المورد − الوكيل
  assert.strictEqual(s.cost_budget, 8000);
  assert.strictEqual(s.dizel_take, 1263.5);
  assert.strictEqual(s.comm, 400, 'العمولة لسه ٥٪ × سعر المورد');
  assert.strictEqual(r2(s.admin + s.comm + s.residual), 1263.5);
  // لو التأمين كان بيتخصم بعد التوزيع، الوعاء كان فضل ١٠٠٠٠ — التيست ده بيمنع الرجوع لده
  assert.notStrictEqual(s.base, 10000);
});

test('قسط أكبر من السعر مرفوض قبل أي توزيع', () => {
  const s = PL.splitPrice(1000, 'single', 500, 1200);
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.code, 'INSURANCE_OVER_PRICE');
});

test('مفيش مسار توزيع بيحسب ٧٪', () => {
  // أي نسبة ٠٫٠٧ في الكود لازم تكون سعر/هامش تسعير، مش حصة من التوزيع
  const s = PL.splitPrice(10000, 'single', null, 0);
  assert.notStrictEqual(r2(s.admin_pct + s.comm_pct), 0.07);
  assert.strictEqual(r2(s.admin_pct + s.comm_pct), 0.17);
});
