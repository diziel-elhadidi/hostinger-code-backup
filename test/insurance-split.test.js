'use strict';
// ============================================================================
// INSURANCE-SPLIT — قسط التأمين في التوزيع، على النموذج الحالي.
//   مصدر القرار (الأحدث): محمد عبر main ١٠:١٥م — «القسط المكتوب على النقلة يكسب، وإلا ١٣٪ × P،
//   والتأمين بيتخصم من حساب العربية وميتضافش كبند على فاتورة العميل». ومعاه نموذج ٢٨ ديسمبر ٩:٠٨–٩:١٠م:
//   عميل = P + إداري ٣٪ · مالك = ٠٫٩٣P − تأمين · وكيل ٢٪ من نصيب ديزل · ديزل = (P + إداري) − ٠٫٩٣P − وكيل.
//   الملف القديم كان بيقيس قاعدة ٢٥ ديسمبر (٢٠٪ عمولة كأساس + القسط فوق السعر) — اتلغت، فالتوقعات
//   اتعادت كتابتها بالحساب من القاعدة الحالية (مفيش توقّع مرقّع).
//   الحالة: سعر النقلة ١٢٬٥٠٠ + قسط مكتوب ١٬٢٧٥.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-insd-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const P = 12500, PREM = 1275;

test('النسب: إداري ٣٪ (فوق السعر) · عمولة ٧٪ · وكيل ٢٪ (نموذج ٢٨ ديسمبر)', () => {
  const r = PL.ratesFor('single');
  assert.equal(r.admin_pct, 0.03);
  assert.equal(r.comm_pct, 0.07);
  assert.equal(r.agent_pct, 0.02);
});

test('القسط المكتوب ١٬٢٧٥ يكسب (مش ١٣٪ × ١٢٬٥٠٠ = ١٬٦٢٥)', () => {
  const s = PL.splitPrice(P, 'single', null, PREM);
  assert.equal(r2(s.insurance_reserved), 1275);
  // لو مفيش قسط مكتوب: ١٣٪ × ١٢٬٥٠٠ = ١٬٦٢٥
  const z = PL.splitPrice(P, 'single', null, 0);
  assert.equal(r2(z.insurance_reserved), 1625);
});

test('التوزيع على ١٢٬٥٠٠ + قسط ١٬٢٧٥: عربية ١٠٬٣٥٠ · وكيل ٢٥٠ · ديزل ١٬٠٠٠ · عميل ١٢٬٨٧٥', () => {
  const s = PL.splitPrice(P, 'single', null, PREM);
  assert.equal(r2(s.admin), 375);            // ٣٪ × ١٢٬٥٠٠
  assert.equal(r2(s.invoice), 12875);        // ١٢٬٥٠٠ + ٣٧٥
  assert.equal(r2(s.owner_net), 10350);      // ٠٫٩٣ × ١٢٬٥٠٠ = ١١٬٦٢٥ − ١٬٢٧٥
  assert.equal(r2(s.agent), 250);            // ٢٪ × ١٢٬٥٠٠
  assert.equal(r2(s.dizel_take), 1000);      // (١٢٬٥٠٠ + ٣٧٥) − ١١٬٦٢٥ − ٢٥٠
});

test('القفل: ١٠٬٣٥٠ + ١٬٢٧٥ + ١٬٠٠٠ + ٢٥٠ = ١٢٬٨٧٥ = اللي العميل بيدفعه', () => {
  const s = PL.splitPrice(P, 'single', null, PREM);
  assert.equal(r2(r2(s.owner_net) + r2(s.insurance_reserved) + r2(s.dizel_take) + r2(s.agent)), r2(s.invoice));
});

test('الضريبة برّه التوزيع: ١٤٪ × ١٢٬٨٧٥ = ١٬٨٠٢٫٥ والسعر ما بيتغيرش بيها', () => {
  const s = PL.splitPrice(P, 'single', null, PREM);
  assert.equal(r2(s.invoice), 12875);
  assert.equal(r2(0.14 * 12875), 1802.5);
});

test('القسط مش بند على العميل: الفاتورة هي نفسها بقسط وبلا قسط', () => {
  const a = PL.splitPrice(P, 'single', null, PREM);
  const b = PL.splitPrice(P, 'single', null, 0);
  assert.equal(r2(a.invoice), r2(b.invoice));
  assert.equal(r2(a.admin), r2(b.admin));
  assert.equal(r2(a.dizel_take), r2(b.dizel_take));
  assert.equal(r2(a.agent), r2(b.agent));
  // الفرق كله في حساب العربية: ١١٬٦٢٥ − ١٬٢٧٥ = ١٠٬٣٥٠ مقابل ١١٬٦٢٥ − ١٬٦٢٥ = ١٠٬٠٠٠
  assert.equal(r2(a.owner_net) - r2(b.owner_net), 350);
});

test('الحد الأدنى لنصيب ديزل: ٨٪ × ١٢٬٥٠٠ = ١٬٠٠٠ — والحد الحالي ١٬٠٠٠ مش أقل منه', () => {
  const s = PL.splitPrice(P, 'single', null, PREM);
  assert.equal(r2(0.08 * P), 1000);
  assert.equal(r2(s.dizel_take), 1000);
});

test('نصيب ديزل موجب دايمًا على تلات أسعار (٥٬٠٠٠ · ١٢٬٥٠٠ · ٥٠٬٠٠٠)', () => {
  for (const p of [5000, 12500, 50000]) {
    const s = PL.splitPrice(p, 'single', null, 0);
    assert.ok(r2(s.dizel_take) > 0, 'سعر ' + p + ' ⇒ ديزل ' + s.dizel_take);
    assert.equal(r2(r2(s.owner_net) + r2(s.insurance_reserved) + r2(s.dizel_take) + r2(s.agent)), r2(s.invoice), 'القفل على ' + p);
  }
});

test('توافق pricelayer مع settle — موديل owner-net-80: ٦١٥٠٠ / ٤٩٥٠٠ / قسط مكتوب ١٬٥٠٠', () => {
  // قرار محمد ٣١ ديسمبر: المالك ٨٠٪ من سعر المورد دايمًا (مفيش pass-through)، والتأمين والوكيل من المورد،
  // والقسط المكتوب على النقلة بيكسب لو موجود.
  const s = PL.splitPrice(61500, 'single', 49500, 1500);
  assert.equal(r2(s.cost_budget), 39600);            // ٨٠٪ × ٤٩٬٥٠٠
  assert.equal(r2(s.insurance_reserved), 1500);      // القسط المكتوب يكسب
  assert.equal(r2(s.agent), 990);                    // ٢٪ × ٤٩٬٥٠٠
  assert.equal(r2(s.dizel_take), 21255);             // (٦١٥٠٠+١٨٤٥) − ٣٩٦٠٠ − ١٥٠٠ − ٩٩٠
  assert.equal(r2(r2(s.cost_budget) + r2(s.insurance_reserved) + r2(s.dizel_take) + r2(s.agent)), r2(s.invoice));
});
