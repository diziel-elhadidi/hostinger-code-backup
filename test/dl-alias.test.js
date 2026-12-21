'use strict';
// اختبار وحدة لـdlalias: القرار بين آخر نسخة متاحة والنسخة الاحتياطية.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../dlalias');

test('آخر نسخة متاحة → رابطها', () => {
  assert.strictEqual(A.pick({ latest: { available: true, url: '/download/apk/client/client-0.3.0+2204.apk' }, fallback: 'x' }), '/download/apk/client/client-0.3.0+2204.apk');
});
test('آخر نسخة غير متاحة + احتياطية → الاحتياطية', () => {
  assert.strictEqual(A.pick({ latest: { available: false, url: '/gone.apk' }, fallback: 'https://dashboard.diziel.app/f.apk' }), 'https://dashboard.diziel.app/f.apk');
});
test('غير متاحة ومفيش احتياطية → فاضي', () => {
  assert.strictEqual(A.pick({ latest: { available: false, url: '/gone.apk' }, fallback: null }), '');
});
test('مفيش تطبيق → فاضي', () => {
  assert.strictEqual(A.pick(null), '');
});
test('target بيلاقي التطبيق من السجل', () => {
  const reg = { apps: [{ key: 'client', latest: { available: true, url: '/a.apk' } }, { key: 'staff', latest: { available: false }, fallback: '/b.apk' }] };
  assert.strictEqual(A.target(reg, 'client'), '/a.apk');
  assert.strictEqual(A.target(reg, 'staff'), '/b.apk');
  assert.strictEqual(A.target(reg, 'partner'), '');
  assert.strictEqual(A.target(null, 'client'), '');
});
