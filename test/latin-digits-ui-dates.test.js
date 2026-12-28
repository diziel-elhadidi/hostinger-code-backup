'use strict';
/**
 * قرار محمد 285264637 (٢٨ ديسمبر ٢٠٢٦): أرقام لاتينية في كل الواجهة — الكلام وأسماء الشهور والوحدات تفضل عربي.
 * الاختبار بيقرا السطر الحقيقي من public/app.js ويشغّله، مش نسخة من عندي.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const LINE = SRC.split('\n').find((l) => l.startsWith('const dzDigits = '));
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;

function realDzDigits() {
  assert.ok(LINE, 'سطر dzDigits مش موجود في public/app.js');
  // eslint-disable-next-line no-new-func
  return new Function(LINE + '\n; return dzDigits;')();
}

test('dzDigits الحقيقي مبيطلعش أرقام عربية-هندية', () => {
  const dzDigits = realDzDigits();
  const out = dzDigits('15 أغسطس 2026');
  assert.ok(!AR_DIGITS.test(out), 'فيه أرقام عربية-هندية: ' + out);
  assert.strictEqual(out, '15 أغسطس 2026');
});

test('تاريخ بالشكل اللي fmtDate بيبنيه = أرقام لاتينية + اسم شهر عربي', () => {
  const dzDigits = realDzDigits();
  const DZ_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const d = new Date('2026-08-15T00:00:00+02:00');
  const out = dzDigits(`${d.getDate()} ${DZ_MONTHS[d.getMonth()]} ${d.getFullYear()}`);
  assert.strictEqual(out, '15 أغسطس 2026');
  assert.ok(!AR_DIGITS.test(out));
});

test('الوقت في fmtDT لاتيني', () => {
  const dzDigits = realDzDigits();
  const out = dzDigits('09:40');
  assert.strictEqual(out, '09:40');
  assert.ok(!AR_DIGITS.test(out));
});

test('المبلغ ٧٢٬٢١٣٫٣٠ لاتيني زي باقي الشاشة', () => {
  const money = Number(72213.3).toLocaleString('ar-EG-u-nu-latn', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  assert.strictEqual(money, '72,213.30');
  assert.ok(!AR_DIGITS.test(money));
});
