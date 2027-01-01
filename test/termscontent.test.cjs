'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const c = require('../archive/termscontent.js');   // ٢ يناير ٢٠٢٧: الوحدة اتأرشفت (منطق خالص بلا أي مسار منتج) — التيست بيفضل يقيسها

const HASH = 'a'.repeat(64);

function goodText(over) {
  const base = [
    'بيانات الشركة',
    'السجل التجاري: ٢٣١٤٥٠ · البطاقة الضريبية: ٧٦٢٦٩٢٩٠١',
    'إصدار: ٢ · بصمة ' + HASH,
    'التعريفات',
    'الطلب وعرض السعر',
    'الأسعار والرسوم',
    'البوليصة وإثبات التسليم',
    'العطلة والانتظار',
    'التأمين على البضاعة',
    'المسؤولية وحدود التعويض',
    'الإلغاء',
    'الشكاوى',
    'القوة القاهرة',
    'الخصوصية والبيانات',
    'القانون الحاكم وتسوية النزاعات',
    'التعديلات والإشعارات',
  ].join('\n');
  return over ? base + '\n' + over : base;
}

test('نص كامل ونضيف: يعدي', () => {
  const r = c.lintTerms(goodText());
  assert.equal(r.ok, true);
  assert.deepEqual(r.problems, []);
});

test('نص فاضي: يترفض', () => {
  const r = c.lintTerms('');
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].code, c.ERR.EMPTY);
});

test('سطر «مسودة» بيمنع النشر', () => {
  const r = c.lintTerms(goodText('مسودة — مش دليل إغلاق'));
  assert.equal(r.ok, false);
  assert.equal(r.counts[c.ERR.DRAFT_MARKER], 1);
});

test('«قيد المراجعة» بيمنع النشر', () => {
  const r = c.lintTerms(goodText('حالة المراجعة: قيد المراجعة القانونية'));
  assert.equal(r.ok, false);
  assert.equal(r.counts[c.ERR.REVIEW_MARKER], 1);
});

test('علامة داخلية بين أقواس بتمنع النشر', () => {
  const r = c.lintTerms(goodText('[قرار محمد: جدول السداد]'));
  assert.equal(r.ok, false);
  assert.equal(r.counts[c.ERR.INTERNAL_TAG], 1);
});

test('خانة فاضية [___] أو ثلاث نقط بتمنع النشر', () => {
  assert.equal(c.lintTerms(goodText('تاريخ السريان: [___]')).ok, false);
  assert.equal(c.lintTerms(goodText('مدة الشكوى: … يوم')).counts[c.ERR.EMPTY_SLOT], 1);
});

test('مادة ناقصة بتظهر بالاسم', () => {
  const withoutCancellation = goodText().replace('الإلغاء', '');
  const r = c.lintTerms(withoutCancellation);
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => p.code === c.ERR.MISSING_SECTION && p.detail === 'الإلغاء'));
});

test('مفيش رقم إصدار: يترفض', () => {
  const r = c.lintTerms(goodText().replace('إصدار: ٢', 'نسخة'));
  assert.equal(r.ok, false);
  assert.equal(r.counts[c.ERR.MISSING_VERSION], 1);
});

test('مفيش بصمة: يترفض', () => {
  const r = c.lintTerms(goodText().replace(HASH, 'بدون'));
  assert.equal(r.ok, false);
  assert.equal(r.counts[c.ERR.MISSING_FINGERPRINT], 1);
});

test('أكتر من مشكلة بتتجمع كلها مش أول واحدة بس', () => {
  const r = c.lintTerms('مسودة\nإصدار: ١');
  assert.equal(r.ok, false);
  assert.ok(r.problems.length > 3);
  assert.ok(r.counts[c.ERR.MISSING_SECTION] >= 10);
});

test('مدخل مش نص بيتعامل كنص فاضي', () => {
  assert.equal(c.lintTerms(null).problems[0].code, c.ERR.EMPTY);
});

test('العدّ بيحسب كل الخانات الفاضية مش أول واحدة بس', () => {
  const r = c.lintTerms(goodText('أ: …\nب: …\nج: [___]'));
  assert.equal(r.counts[c.ERR.EMPTY_SLOT], 1);
  assert.match(r.problems.find((p) => p.code === c.ERR.EMPTY_SLOT).detail, /× 3/);
});
