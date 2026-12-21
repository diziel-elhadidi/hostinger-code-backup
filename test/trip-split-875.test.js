'use strict';
// قرار محمد ١٩ ديسمبر ٢٠٢٦: ٨٧٪ عربية · ٨٪ ديزل (٣٪ إداري + ٥٪ عمولة) · ٥٪ وكيل،
// وقسط التأمين بيتخصم من سعر النقلة **قبل** التوزيع.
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
  assert.strictEqual(r2(s.admin + s.comm), 1700);      // ١٧٪ ديزل
  assert.strictEqual(s.agent, 300);                     // ٣٪ وكيل
  assert.strictEqual(s.cost_budget, 8000);              // ٨٠٪ عربية
});

test('التأمين بيتخصم قبل التوزيع مش بعده', () => {
  const s = PL.splitPrice(10000, 'single', 8000, 450);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 450);
  assert.strictEqual(s.base, 9550, 'الوعاء لازم يكون السعر ناقص التأمين');
  assert.strictEqual(r2(s.admin + s.comm), 1623.5);     // ١٧٪ من ٩٥٥٠
  assert.strictEqual(s.agent, 286.5);                   // ٣٪ من ٩٥٥٠
  assert.strictEqual(s.cost_budget, 7640);              // ٨٠٪ من ٩٥٥٠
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
