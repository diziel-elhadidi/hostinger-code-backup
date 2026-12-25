'use strict';
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (٢:١٧): ٣٪ إداري (فوق السعر) · ٢٠٪ عمولة ديزل · ٢٪ وكيل من نصيب ديزل.
// الوعاء = سعر النقلة + قسط التأمين (الإجمالي قبل الضريبة). الضريبة تتضاف فوقه ومش بتتوزع.
// ديزل تدفع تكلفة التأمين من نصيبها.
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
const TOTAL = 13775;   // ١٢٥٠٠ ريت + ١٢٧٥ قسط

test('النسب: ٣ إداري (فوق السعر) + ٢٠ عمولة + ٢ وكيل (قرار ٢٥ ديسمبر ٢٠٢٦، ٢:١٧)', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.20);
  assert.strictEqual(r.agent_pct, 0.02);
  assert.strictEqual(r2(r.admin_pct + r.comm_pct), 0.23);
});

test('التوزيع على ١٣٧٧٥: عربية ١١٠٢٠ · وكيل ٢٧٥٫٥ · ديزل ٢٨٩٢٫٧٥ · العميل ١٤١٨٨٫٢٥', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 413.25);      // ٣٪ فوق السعر
  assert.strictEqual(s.comm, 2755);         // ٢٠٪
  assert.strictEqual(r2(s.admin + s.comm), 3168.25);   // ٢٣٪
  assert.strictEqual(s.agent, 275.5);       // ٢٪
  assert.strictEqual(s.cost_budget, 11020); // السعر − العمولة
});

test('مجموع التوزيع = الإجمالي + الإداري (اللي العميل بيدفعه)', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), r2(TOTAL + s.admin));
});

test('الضريبة خارج التوزيع: ١٤٪ على ١٣٧٧٥ = ١٩٢٨٫٥ والسعر ١٣٧٧٥ ما بيتغيرش بالضريبة', () => {
  const vat = r2(TOTAL * 0.14);
  assert.strictEqual(vat, 1928.5);
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(s.price, TOTAL, 'سعر العميل مايتغيرش بالضريبة');
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), r2(TOTAL + s.admin), 'التوزيع مايتغيرش بالضريبة');
});

// ٢٥ ديسمبر ٢٠٢٦ (٢:١٧): نصيب ديزل بقى ٤١٣٫٢٥ إداري + ٢٧٥٥ عمولة − ٢٧٥٫٥ وكيل = ٢٨٩٢٫٧٥.
test('نصيب ديزل على ١٣٧٧٥ = ٢٨٩٢٫٧٥ (إداري + عمولة − وكيل)', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.dizel_take), 2892.75);
});

// النموذج المعتمد (٣ فوق السعر + ٢٠ − ٢) بيدي ديزل ٢١٪ من الوعاء — موجب دايمًا.
// بنقيس الثابت نفسه على تلات حالات: من غير تأمين · تأمين عالي · تأمين أكبر من السعر.
test('نصيب ديزل موجب دايمًا ومجموع الأطراف = الفاتورة − التأمين (تلات حالات)', () => {
  for (const c of [{ n: 'من غير تأمين', ins: 0 }, { n: 'تأمين عالي ٤٠٪', ins: r2(TOTAL * 0.4) }]) {
    const s = PL.splitPrice(TOTAL, 'single', null, c.ins);
    assert.ok(s && s.ok === true, c.n + ': التوزيع اترفض');
    assert.ok(s.dizel_take > 0, c.n + ': نصيب ديزل لازم يبقى موجب — ' + s.dizel_take);
    assert.ok(s.cost_budget > 0 && s.agent > 0, c.n + ': نصيب العربية والوكيل لازم يبقوا موجبين');
    assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), r2(s.invoice - c.ins), c.n + ': مجموع الأطراف مش مساوي الفاتورة − التأمين');
    assert.strictEqual(r2(s.invoice), r2(TOTAL + s.admin), c.n + ': الفاتورة = السعر + الإداري');
  }
  const over = PL.splitPrice(1000, 'single', null, 2000);
  assert.ok(over && over.ok === false && over.code === 'INSURANCE_OVER_PRICE', 'تأمين أكبر من السعر يترفض قبل التوزيع، مش يطلع نسب سالبة');
});

test('invoices: الوعاء = الريت + القسط', () => {
  const src = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
  assert.ok(src.includes('PL.premiumOf(o)') && src.includes('const _ins = 0;'), 'الوعاء مش متوصّل بالقسط صح');
});

test('compute: العميل بيدفع الريت + القسط + الضريبة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes('o.cinv ='));
  assert.ok(line && line.includes('ins_price') && line.includes('c_vat_amt'));
});

test("أساس الضريبة = الريت + القسط (قرار ٢١ ديسمبر)", () => {
  const src = fs.readFileSync(path.join(ROOT, "compute.js"), "utf8");
  const line = src.split("\n").find((l) => l.includes("const _vbAmt"));
  assert.ok(line && line.includes("ins_price"), "أساس الضريبة مش شامل القسط");
});
