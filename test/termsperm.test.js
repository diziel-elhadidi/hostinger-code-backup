'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { termsEditError } = require('../termsperm');

test('مفيش نقلات مفتوحة = مفيش مانع', () => {
  assert.strictEqual(termsEditError(0), null);
  assert.strictEqual(termsEditError('0'), null);
});

// MSA-0101 (١ يناير ٢٠٢٧): النص اتغيّر من «فيه» لـ«يوجد» في تحويل الفصحى — التيست كان مربوط بالنص القديم بالحرف. الفحص المقصود هو العدد والرسالة، مش الكلمة.
test('نقلة مفتوحة واحدة بتمنع', () => {
  assert.match(termsEditError(1), /1 نقلة مفتوحة/);
  assert.match(termsEditError(7), /7 نقلة مفتوحة/);
});

test('قيمة غلط أو سالبة أو فاضية مش بتكسر', () => {
  assert.strictEqual(termsEditError(null), null);
  assert.strictEqual(termsEditError(undefined), null);
  assert.strictEqual(termsEditError('abc'), null);
  assert.strictEqual(termsEditError(-2), null);
});

test('نص رقمي بيتقري', () => {
  assert.match(termsEditError('3'), /3 نقلة/);
});

test('الرسالة بتقول يعمل إيه', () => {
  assert.match(termsEditError(2), /بعد ما تتقفل/);
});
