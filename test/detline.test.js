'use strict';
const test = require('node:test');
const assert = require('node:assert');
// 2026-12-18: بيشتغل لو الملفات جنب بعضها (جذر الشجرة) أو الاختبار في test/ والكود في الجذر
const __req = (n) => { try { return require('./' + n); } catch (e) { return require('../' + n); } };
const { detentionLine, fmtH } = __req('detline');

test('من غير بيانات عطلة مفيش سطر', () => {
  assert.strictEqual(detentionLine(null), '');
  assert.strictEqual(detentionLine(undefined), '');
  assert.strictEqual(detentionLine('x'), '');
});

test('السطر بيقول مين يتحملها', () => {
  const t = detentionLine({ bearer: 'العميل' });
  assert.match(t, /الجهة اللي بتتحملها: العميل/);
  assert.match(detentionLine({ bearer: 'الشركة' }), /بتتحملها: الشركة/);
});

test('لو الجهة مش محددة بيقول حسب الاتفاق', () => {
  assert.match(detentionLine({}), /بتتحملها: حسب الاتفاق/);
});

test('السعر والبلوك بيتطبعوا', () => {
  const t = detentionLine({ bearer: 'العميل', rate_c: 500, block_hours: 6 });
  assert.match(t, /سعر العطلة 500 ج لكل بلوك 6 ساعات/);
  assert.match(t, /أي جزء من البلوك بيتحسب بلوك كامل/);
});

test('البلوك الافتراضي ٦ ساعات لو مش متحدد', () => {
  assert.match(detentionLine({}), /بلوك 6 ساعات/);
});

test('المدة المجانية بالساعات من عرض السعر', () => {
  const t = detentionLine({ free_load_h: 4, free_unload_h: 0 });
  assert.match(t, /تحميل 4 ساعة/);
  assert.match(t, /تفريغ بدون سماح/);
});

test('من غير سعر بيقول حسب الاتفاق مش صفر', () => {
  const t = detentionLine({ rate_c: null, block_hours: 6 });
  assert.match(t, /سعر العطلة حسب الاتفاق/);
  assert.doesNotMatch(t, /0 ج/);
});

test('السعر السالب أو الغلط مش بيتطبع', () => {
  assert.match(detentionLine({ rate_c: -5 }), /حسب الاتفاق/);
  assert.match(detentionLine({ rate_c: 'abc' }), /حسب الاتفاق/);
});

test('fmtH بترجع نص عربي مفهوم', () => {
  assert.strictEqual(fmtH(0), 'بدون سماح');
  assert.strictEqual(fmtH(4), '4 ساعة');
  assert.strictEqual(fmtH(2.5), '2.5 ساعة');
  assert.strictEqual(fmtH(null), '');
});
