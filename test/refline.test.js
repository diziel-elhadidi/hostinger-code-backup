'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { refLine } = require('../refline');

test('من غير وكيل ومن غير رقم مفيش سطر', () => {
  assert.strictEqual(refLine('', ''), '');
  assert.strictEqual(refLine(null, null), '');
  assert.strictEqual(refLine('   ', '  '), '');
});

test('اسم الوكيل لوحده', () => {
  assert.strictEqual(refLine('أحمد سمير', ''), 'سطر الإحالة — وكيل ديزل اللي سجّل العميل: أحمد سمير');
});

test('الاسم والرقم مع بعض', () => {
  const s = refLine('أحمد سمير', 'agt-0007-ab12cd');
  assert.match(s, /أحمد سمير/);
  assert.match(s, /رقم الإحالة: AGT-0007-AB12CD/);
});

test('الرقم لوحده', () => {
  assert.match(refLine('', 'AGT-0001-XXXXXX'), /رقم الإحالة: AGT-0001-XXXXXX/);
});

test('المسافات الزايدة بتتظبط والاسم الطويل بيتقص', () => {
  assert.match(refLine('  أحمد   سمير  ', ''), /: أحمد سمير$/);
  assert.strictEqual(refLine('ا'.repeat(200), '').length, 'سطر الإحالة — وكيل ديزل اللي سجّل العميل: '.length + 80);
});
