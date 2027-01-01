'use strict';
// ============================================================================
// no-client-installment-request.test.js — قرار محمد ٣١ ديسمبر ٢٠٢٦ («ايوا مايظهرش ميزه ليه»):
//   العميل **مابيطلبش** تقسيط. التقسيط بيتفتح من الشركة وشروطه في إعدادات الطلب.
//
//   التيست ده بيحرس الحاجة اللي بتضيع بسهولة: إن الباب مايرجعش تاني —
//   لا راوت، لا رسالة، لا نص في الكود بيوعد العميل إنه يطلب.
//
//   node test/no-client-installment-request.test.js
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('مفيش راوت installment-decision في السيرفر', () => {
  const s = read('server.js');
  assert.ok(!/p\[2\]\s*===\s*'installment-decision'/.test(s), 'راوت حسم طلب الأقساط لسه موجود');
  assert.ok(!/installment-decision'\s*&&/.test(s), 'شرط الراوت لسه موجود');
});

test('مفيش رسالة بتقول للعميل إنه يطلب أقساط', () => {
  const s = read('server.js');
  assert.ok(!s.includes('العميل لم يطلب أقساطًا'), 'رسالة «العميل لم يطلب أقساطًا» لسه موجودة');
});

test('creditterms مابيوعدش العميل بطلب أقساط', () => {
  const c = read('creditterms.js');
  assert.ok(!c.includes('العميل يقدر يطلب أقساط'), 'نص بيوعد العميل إنه يطلب أقساط لسه موجود');
  assert.ok(c.includes('الشركة'), 'النص لازم يقول إن الشركة هي اللي بتحدد');
});

test('الشركة هي اللي بتفتح التقسيط — النص موجود', () => {
  const c = read('creditterms.js');
  assert.ok(/بتتحدد من الشركة|الشركة هي اللي بتفتح/.test(c), 'مفيش نص بيقول إن الشركة هي اللي بتفتح التقسيط');
});

console.log('OK — مفيش باب للعميل يطلب تقسيط');
