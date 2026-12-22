'use strict';
// ٢٢ ديسمبر ٢٠٢٦ (قرار محمد 220855224 — عبر main): إداري ٣٪ · عمولة ٥٪ · وكيل ٣٪.
//   كان ١٢/٥/٣ من كوميت f4e7eb7c (٢١ ديسمبر) — اتلغى بقراره. الأرقام تحت على القرار الجديد:
//   13,775 → إداري 413.25 · عمولة 688.75 (ديزل 1,102) · وكيل 413.25 · عربية 12,259.75.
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

test('النسب: ٣ إداري + ٥ عمولة + ٣ وكيل', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.05);
  assert.strictEqual(r.agent_pct, 0.03);
  assert.strictEqual(r2(r.admin_pct + r.comm_pct), 0.08);
});

test('التوزيع على ١٣٧٧٥: عربية ١٢٢٥٩٫٧٥ · وكيل ٤١٣٫٢٥ · ديزل ١١٠٢', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 413.25);      // ٣٪
  assert.strictEqual(s.comm, 688.75);       // ٥٪
  assert.strictEqual(r2(s.admin + s.comm), 1102);      // ديزل ٨٪
  assert.strictEqual(s.agent, 413.25);      // ٣٪
  assert.strictEqual(s.cost_budget, 12259.75); // ٨٩٪
});

test('مجموع التوزيع = الإجمالي قبل الضريبة بالظبط', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.cost_budget + s.agent + s.admin + s.comm), TOTAL);
});

test('الضريبة خارج التوزيع: ١٤٪ على ١٣٧٧٥ = ١٩٢٨٫٥ → العميل ١٥٧٠٣٫٥', () => {
  const vat = r2(TOTAL * 0.14);
  assert.strictEqual(vat, 1928.5);
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.cost_budget + s.agent + s.admin + s.comm), TOTAL, 'التوزيع مايتغيرش بالضريبة');
  assert.strictEqual(r2(TOTAL + vat), 15703.5);
});

test('ديزل صافيها = ٨٪ − ١١٠٠ تكلفة التأمين = ٢', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.admin + s.comm - 1100), 2);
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
