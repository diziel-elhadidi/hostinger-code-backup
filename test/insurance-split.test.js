'use strict';
// قرار محمد ٢١ ديسمبر (نهائي): ٨٠٪ عربية · ٣٪ وكيل · ١٧٪ ديزل (١٢ إداري + ٥ عمولة).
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

test('النسب: ١٢ إداري + ٥ عمولة + ٢ وكيل (قرار ٢٣ ديسمبر ٢٠٢٦)', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.12);
  assert.strictEqual(r.comm_pct, 0.05);
  assert.strictEqual(r.agent_pct, 0.02);
  assert.strictEqual(r2(r.admin_pct + r.comm_pct), 0.17);
});

test('التوزيع على ١٣٧٧٥: عربية ١١١٥٧٫٧٥ · وكيل ٢٧٥٫٥ · ديزل ٢٣٤١٫٧٥', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 1653);        // ١٢٪
  assert.strictEqual(s.comm, 688.75);       // ٥٪
  assert.strictEqual(r2(s.admin + s.comm), 2341.75);   // ديزل ١٧٪
  assert.strictEqual(s.agent, 275.5);       // ٢٪
  assert.strictEqual(s.cost_budget, 11157.75); // ٨١٪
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

test('ديزل صافيها = ١٧٪ − ١١٠٠ تكلفة التأمين = ١٢٤١٫٧٥', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.admin + s.comm - 1100), 1241.75);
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
