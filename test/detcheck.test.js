'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { detRateWarn } = require('../detcheck');

test('سعر المورد أعلى من العميل = تحذير', () => {
  const w = detRateWarn(500, 700);
  assert.match(w, /سعر عطلة المورد \(700\) أعلى من سعر عطلة العميل \(500\)/);
});

test('سعرين متساويين مفيش تحذير', () => {
  assert.strictEqual(detRateWarn(500, 500), '');
});

test('سعر المورد أقل مفيش تحذير', () => {
  assert.strictEqual(detRateWarn(500, 300), '');
});

test('ناقص واحد منهم مفيش تحذير', () => {
  assert.strictEqual(detRateWarn(null, 700), '');
  assert.strictEqual(detRateWarn(500, null), '');
  assert.strictEqual(detRateWarn(undefined, undefined), '');
});

test('صفر أو سالب مش تحذير', () => {
  assert.strictEqual(detRateWarn(0, 700), '');
  assert.strictEqual(detRateWarn(-1, 700), '');
  assert.strictEqual(detRateWarn(500, 0), '');
});

test('نص مش رقم مش بيكسر', () => {
  assert.strictEqual(detRateWarn('abc', 700), '');
  assert.strictEqual(detRateWarn(500, 'abc'), '');
});

test('نص رقمي بيتقري', () => {
  assert.match(detRateWarn('500', '650'), /\(650\)/);
});
