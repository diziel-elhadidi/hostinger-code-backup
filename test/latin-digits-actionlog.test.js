'use strict';
/**
 * قرار محمد 285264637 (٢٨ ديسمبر ٢٠٢٦): أرقام لاتينية في المخرجات.
 * تقرير سجل الإجراءات (actionlog.screenHtml) كان بيطبع العدّادات بأرقام عربية-هندية عبر arNum.
 * الاختبار بيقرا السطر الحقيقي من actionlog.js ويشغّله.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'actionlog.js'), 'utf8');
const LINE = SRC.split('\n').find((l) => l.startsWith('function arNum('));
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;

function realArNum() {
  assert.ok(LINE, 'سطر arNum مش موجود في actionlog.js');
  // eslint-disable-next-line no-new-func
  return new Function(LINE + '\n; return arNum;')();
}

test('arNum الحقيقي مبيطلعش أرقام عربية-هندية', () => {
  const arNum = realArNum();
  assert.strictEqual(arNum(1234), '1234');
  assert.ok(!AR_DIGITS.test(arNum(1234)));
});

test('صفر وعدد كبير — لاتيني برضه', () => {
  const arNum = realArNum();
  assert.strictEqual(arNum(0), '0');
  assert.strictEqual(arNum(72213), '72213');
  assert.ok(!AR_DIGITS.test(arNum(72213)));
});

test('الوحدة مُصدَّرة فعلاً في actionlog', () => {
  const mod = require(path.join(__dirname, '..', 'actionlog.js'));
  assert.strictEqual(typeof mod.screenHtml, 'function', 'screenHtml لازم يكون مصدَّر');
});
