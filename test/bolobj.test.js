'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { objectionNotice } = require('../bolobj');

test('من غير رقم بوليصة مفيش إشعار', () => {
  assert.strictEqual(objectionNotice('', 'سبب'), null);
  assert.strictEqual(objectionNotice(null, 'سبب'), null);
});

test('الإشعار بيحمل رقم البوليصة والسبب', () => {
  const n = objectionNotice('BOL-2026-101', 'عجز ٣ شكاير وقت التسليم');
  assert.strictEqual(n.title, 'اعتراض العميل على بوليصة');
  assert.match(n.body, /BOL-2026-101/);
  assert.match(n.body, /عجز ٣ شكاير/);
  assert.strictEqual(n.url, '/supplier/#/operations');
  assert.strictEqual(n.tag, 'bolobj-BOL-2026-101');
});

test('من غير سبب الإشعار يفضل شغال', () => {
  const n = objectionNotice('BOL-2026-102', '');
  assert.strictEqual(n.body, 'BOL-2026-102');
});

test('السبب الطويل بيتقص عند ٢٠٠ حرف', () => {
  const n = objectionNotice('BOL-2026-103', 'ا'.repeat(500));
  assert.strictEqual(n.body.length, 'BOL-2026-103 — '.length + 200);
});

test('فواصل الأسطر بتتحول مسافة واحدة', () => {
  const n = objectionNotice('BOL-2026-104', 'سطر\r\nتاني');
  assert.strictEqual(n.body, 'BOL-2026-104 — سطر تاني');
});
