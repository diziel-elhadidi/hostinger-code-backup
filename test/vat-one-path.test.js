'use strict';
// ============================================================================
// vat-one-path.test.js — قاعدة محمد 323618708: «يبقو واحد مفيش مسارين».
//   الضريبة ليها **مسار واحد**: vatguard.vatApplies. مفيش نسخة بديلة في أي catch.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');

test('مفيش مسار بديل للضريبة في catch', () => {
  assert.ok(!/catch\s*\([^)]*\)\s*\{\s*return\s+String\(o\.c_vat[^}]*=== 'نعم'/.test(src),
    'لسه فيه catch بيرجّع قرار ضريبة من الحقل مباشرة');
});

test('القرار بيتاخد من vatguard بس', () => {
  const calls = src.match(/vatguard'\)\.vatApplies\(/g) || [];
  assert.ok(calls.length >= 1, 'مفيش نداء لـvatguard.vatApplies في compute.js');
});

test('لو vatguard رمت، الحساب بيقف بكود واضح', () => {
  assert.ok(src.includes("VAT_GUARD_FAILED"), 'مفيش كود خطأ VAT_GUARD_FAILED');
  assert.ok(/throw x;/.test(src), 'الـcatch مابيرميش — يعني بيبلع');
});

test('الوقوع بيتسجل في التدقيق', () => {
  assert.ok(src.includes("'vat_guard_failed'"), 'مفيش صف تدقيق vat_guard_failed');
});

test('شرط «مش لا» المكرر اتشال', () => {
  assert.ok(!src.includes("trim() !== 'لا' && (() => { try { return require('./vatguard')"),
    'لسه فيه شرط مكرر قبل النداء');
});
