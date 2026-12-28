'use strict';
/**
 * قرار محمد 285264637 (٢٨ ديسمبر ٢٠٢٦): أرقام لاتينية، الوحدة عربية.
 * ratedefaults.fmt كان بيرجّع النسبة بالعربي بأرقام عربية-هندية ('٢٪').
 */
const test = require('node:test');
const assert = require('node:assert');
const R = require('../ratedefaults');

const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;

test('fmt(0.02).ar = 2٪ بأرقام لاتينية وعلامة النسبة العربية', () => {
  const x = R.fmt(0.02);
  assert.strictEqual(x.ar, '2٪');
  assert.ok(!AR_DIGITS.test(x.ar), 'فيه أرقام عربية-هندية: ' + x.ar);
});

test('نسبة بكسر عشري: 7.35٪', () => {
  const x = R.fmt(0.0735);
  assert.strictEqual(x.ar, '7.35٪');
  assert.ok(!AR_DIGITS.test(x.ar));
});

test('القيمة المخزّنة متتغيّرش — التنسيق عرض بس', () => {
  const x = R.fmt(0.0735);
  assert.strictEqual(x.pct, 0.0735);
  assert.strictEqual(x.value, 7.35);
  assert.strictEqual(x.en, '7.35%');
});
