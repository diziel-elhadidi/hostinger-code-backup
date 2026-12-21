'use strict';
// قرار محمد ١٩ ديسمبر (تنفيذ ٢١ ديسمبر، اختيار (أ)):
//   قسط التأمين بيتخصم من سعر النقلة قبل التوزيع، والعميل بيدفع سعر النقلة كامل،
//   والقسط جزء من السعر — ممنوع يتضاف تاني على الفاتورة (تحصيل مزدوج).
//   وممنوع حالة تدفع فيها ديزل قسط تأمين ومتحصلوش من العميل.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-ins-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('premiumOf: القسط من ins_price، ولو مش متسجل صفر', () => {
  assert.strictEqual(PL.premiumOf({ ins_price: 1275 }), 1275);
  assert.strictEqual(PL.premiumOf({}), 0);
  assert.strictEqual(PL.premiumOf(null), 0);
  assert.strictEqual(PL.premiumOf({ insurance: 900 }), 900);
});

test('OP-2026-130048: الوعاء ١١٢٢٥ والتوزيع ٨٧/٨/٥', () => {
  const op = { client_price: 12500, ins_price: 1275, ins_cost: 1100 };
  const prem = PL.premiumOf(op);
  const s = PL.splitPrice(op.client_price, 'single', null, prem);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 1275);
  assert.strictEqual(s.base, 11225);
  assert.strictEqual(s.admin, 336.75);
  assert.strictEqual(s.comm, 561.25);
  assert.strictEqual(r2(s.admin + s.comm), 898);        // نصيب ديزل ٨٪ من الوعاء
  assert.strictEqual(s.agent, 561.25);                  // وكيل ٥٪
  assert.strictEqual(s.cost_budget, 9765.75);           // العربية ٨٧٪
  const margin = r2(op.ins_price - op.ins_cost);
  assert.strictEqual(margin, 175);
  assert.strictEqual(r2(s.admin + s.comm + margin), 1073);   // ديزل صافيها = نصيبها + هامش التأمين
});

test('الفاتورة = سعر النقلة كامل — القسط مش بيتضاف تاني', () => {
  const s = PL.splitPrice(12500, 'single', null, 1275);
  assert.strictEqual(s.invoice, 12500, 'الفاتورة لازم تساوي سعر النقلة، مش ١٣٧٧٥');
  assert.notStrictEqual(s.invoice, 12500 + 1275);
});

test('بوابة: تكلفة تأمين بلا قسط محصّل = مرفوض', () => {
  const g = PL.insuranceGuard({ ins_cost: 1100, ins_price: 0 }, 12500);
  assert.strictEqual(g.ok, false);
  assert.strictEqual(g.code, 'INSURANCE_UNCOLLECTED');
});

test('بوابة: قسط أكبر من السعر = مرفوض، والحالة السليمة تعدي', () => {
  assert.strictEqual(PL.insuranceGuard({ ins_price: 2000 }, 1000).code, 'INSURANCE_OVER_PRICE');
  const ok = PL.insuranceGuard({ ins_price: 1275, ins_cost: 1100 }, 12500);
  assert.strictEqual(ok.ok, true);
  assert.strictEqual(ok.premium, 1275);
});

test('compute.js: cinv مابيضيفش ins_price (منع التحصيل المزدوج)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes('o.cinv ='));
  assert.ok(line, 'سطر cinv مش موجود');
  assert.ok(!line.includes('ins_price'), 'cinv رجع يضيف ins_price — تحصيل مزدوج');
});

test('invoices.js: القسط مش صفر مكتوب بإيد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
  assert.ok(!/const _ins = 0;/.test(src), 'invoices.js لسه بيثبّت _ins = 0');
  assert.ok(src.includes('PL.premiumOf(o)'), 'invoices.js مش موصّل بـpremiumOf');
});
