'use strict';
const test = require('node:test');
const assert = require('node:assert');
// 2026-12-18: بيشتغل لو الملفات جنب بعضها (جذر الشجرة) أو الاختبار في test/ والكود في الجذر
const __req = (n) => { try { return require('./' + n); } catch (e) { return require('../' + n); } };
const { nextTermsStamp } = __req('termsstamp');

test('الإصدار الأول يبدأ من ١', () => {
  const r = nextTermsStamp('', '2026-12-18');
  assert.strictEqual(r.terms_version, '1');
});

test('الإصدار بيزيد واحد', () => {
  assert.strictEqual(nextTermsStamp('4', '2026-12-18').terms_version, '5');
  assert.strictEqual(nextTermsStamp(7, '2026-12-18').terms_version, '8');
});

test('تاريخ الإصدار بيتكتب في المفتاحين اللي القارئ بيقراهم', () => {
  const r = nextTermsStamp('2', '2026-12-18');
  assert.strictEqual(r.terms_version_date, '2026-12-18'); // اللي bol.js:122 بيقراه
  assert.strictEqual(r.terms_date, '2026-12-18');         // اللي كان بيتكتب قبل كده — فضل للتوافق
});

test('من غير تاريخ بيتاخد تاريخ النهاردة', () => {
  const today = require('../dzday').today();   // يوم القاهرة — نفس مصدر الكود (compute.js:6)، مش UTC السيرفر
  assert.strictEqual(nextTermsStamp('0').terms_version_date, today);
});

test('تاريخ غلط بيرفض', () => {
  assert.throws(() => nextTermsStamp('1', '18/12/2026'), /YYYY-MM-DD/);
});

test('القيمة الفاضية أو النص الغلط مش بتكسر الترقيم', () => {
  assert.strictEqual(nextTermsStamp(null, '2026-12-18').terms_version, '1');
  assert.strictEqual(nextTermsStamp('abc', '2026-12-18').terms_version, '1');
});
