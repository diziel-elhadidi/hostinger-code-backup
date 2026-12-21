'use strict';
// قرار محمد ٢١ ديسمبر — الاتجاه (ب):
//   العميل يدفع سعر النقلة + قسط التأمين كسطر خدمة ظاهر باسمه «تأمين البضاعة».
//   التوزيع ٨٧/٨/٥ على سعر النقلة، والتأمين على ديزل (٨٧٥? لا: نصيبها + الهامش)، مش على العربية.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-insb-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const PL = require('../pricelayer');
const INV = require('../invoices');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('التوزيع على سعر النقلة ١٢٥٠٠ بلا خصم تأمين', () => {
  const s = PL.splitPrice(12500, 'single', null, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.base, 12500);
  assert.strictEqual(s.admin, 375);
  assert.strictEqual(s.comm, 625);
  assert.strictEqual(s.agent, 625);
  assert.strictEqual(s.cost_budget, 10875);          // ٨٧٪ للعربية
  assert.strictEqual(r2(s.admin + s.comm), 1000);    // ديزل ٨٪
  assert.strictEqual(r2(s.admin + s.comm + 175), 1175);  // + هامش التأمين
});

test('القسط سطر خدمة ظاهر، والعميل يدفع ١٣٧٧٥', () => {
  const o = { c_rate: 12500, client_price: 12500, qty_plan: 1, ins_price: 1275, ins_company: 'مصر للتأمين', declared_value: 850000, c_cur: 'جنيه' };
  const r = INV.linesFor(o);
  const line = (r.lines || []).find((l) => String(l.description).indexOf('تأمين البضاعة') === 0);
  assert.ok(line, 'مفيش سطر تأمين البضاعة');
  assert.strictEqual(line.line_total, 1275);
  assert.ok(String(line.description).includes('850000'), 'السطر لازم يوضّح القيمة المؤمّنة');
  const nawlon = r.lines.find((l) => l.description === 'نولون النقل');
  assert.strictEqual(nawlon.line_total, 12500, 'النولون لازم يفضل ١٢٥٠٠ — القسط مش مدمج');
  const adminAmt = r2(12500 * PL.adminPct());
  assert.strictEqual(r.subtotal, r2(13775 + adminAmt), 'الإجمالي = ١٢٥٠٠ + ١٢٧٥ (+ الرسوم الإدارية)');
});

test('compute.js: cinv بيرجّع يضيف قسط التأمين', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes('o.cinv ='));
  assert.ok(line && line.includes('ins_price'), 'cinv لازم يضيف ins_price في الاتجاه ب');
});

test('invoices.js: التوزيع بلا خصم تأمين (الوعاء = سعر النقلة)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
  assert.ok(/const _ins = 0;/.test(src), 'invoices.js لازم يمرر صفر للتوزيع في الاتجاه ب');
});

test('بوابة: تكلفة تأمين بلا قسط محصّل = مرفوض', () => {
  assert.strictEqual(PL.insuranceGuard({ ins_cost: 1100, ins_price: 0 }, 12500).code, 'INSURANCE_UNCOLLECTED');
  assert.strictEqual(PL.insuranceGuard({ ins_price: 1275, ins_cost: 1100 }, 12500).ok, true);
});
