'use strict';
const test = require('node:test');
const assert = require('node:assert');
// 2026-12-18: بيشتغل لو الملفات جنب بعضها (جذر الشجرة) أو الاختبار في test/ والكود في الجذر
const __req = (n) => { try { return require('./' + n); } catch (e) { return require('../' + n); } };
const { specialTermsRow } = __req('splterms');

test('من غير شروط خاصة مفيش صف', () => {
  assert.strictEqual(specialTermsRow(null), null);
  assert.strictEqual(specialTermsRow(undefined), null);
  assert.strictEqual(specialTermsRow(''), null);
  assert.strictEqual(specialTermsRow('   \n  '), null);
});

test('الصف بيطلع بعنوان واضح والنص زي ما هو', () => {
  const r = specialTermsRow('التسليم بمخزن العميل بالدور الرابع');
  assert.deepStrictEqual(r, ['شروط خاصة على الطلب', 'التسليم بمخزن العميل بالدور الرابع']);
});

test('المسافات الزايدة وفواصل الأسطر بتتشال من الأطراف', () => {
  assert.deepStrictEqual(specialTermsRow('  شرط  \r\n'), ['شروط خاصة على الطلب', 'شرط']);
});

test('النص الطويل بيتقص عند ٣٠٠ حرف', () => {
  const r = specialTermsRow('ا'.repeat(500));
  assert.strictEqual(r[1].length, 300);
});

test('الرقم بيتحول نص مش بيوقع', () => {
  assert.deepStrictEqual(specialTermsRow(123), ['شروط خاصة على الطلب', '123']);
});
