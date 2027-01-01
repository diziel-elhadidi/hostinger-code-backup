'use strict';
// ============================================================================
// installment-plans-from-settings.test.js — قرار محمد ٣١ ديسمبر ٢٠٢٦ («ايوا مايظهرش ميزه ليه»):
//   العميل **مابيطلبش** تقسيط، ومفيش ميزة ظاهرة له. التقسيط بيتفتح من الشركة
//   وشروطه بتتكتب في إعدادات الطلب.
//
//   التيست بيحرس إن الباب مايرجعش: لا راوت · لا رسالة · لا حقل في البوابة · لا قايمة في الكود.
//
//   node test/installment-plans-from-settings.test.js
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
  assert.ok(!s.includes('العميل لم يطلب أقساطًا'), 'رسالة «العميل لم يطلب أقساطًا» لسه موجودة');
});

test('بوابة العميل مابتاخدش طلب تقسيط', () => {
  const p = read('portal.js');
  assert.ok(!p.includes('installment_request'), 'البوابة لسه بتقرا/بتكتب installment_request');
});

test('مفيش قايمة أعداد أقساط مكتوبة في الكود', () => {
  assert.ok(!read('meta.js').includes('installment_plans'), 'installment_plans لسه في meta.js');
  assert.ok(!/'2',\s*'3',\s*'4',\s*'6',\s*'12'/.test(read('portal.js')), 'البوابة لسه فيها قايمة الأعداد المكتوبة');
});

test('creditterms بيقول إن الشركة هي اللي بتحدد', () => {
  const c = read('creditterms.js');
  assert.ok(!c.includes('العميل يقدر يطلب أقساط'), 'نص بيوعد العميل إنه يطلب أقساط');
  assert.ok(/بتتحدد من الشركة|الشركة هي اللي بتفتح/.test(c), 'مفيش نص بيقول إن الشركة هي اللي بتفتح');
});

test('الترجمة لسه شغالة لو القايمة جت من الإعدادات', () => {
  const i = read('i18n.js');
  assert.ok(i.includes("installment_plans"), 'i18n لازم يفضل يترجم القايمة لو الإعدادات فيها أقساط');
});

console.log('OK — مفيش باب للعميل يطلب تقسيط');
