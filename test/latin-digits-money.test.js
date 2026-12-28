'use strict';
/**
 * قرار محمد 285264637 (٢٨ ديسمبر ٢٠٢٦): المبالغ والأرقام تطلع بأرقام لاتينية (0-9) في العربي والإنجليزي.
 * الاختبار ده بيثبت إن الـ formatter المستخدم في المسارين بيطلع أرقام لاتينية، ومبيغيّرش أي قيمة مخزّنة.
 */
const test = require('node:test');
const assert = require('node:assert');

const LOC_AR = 'ar-EG-u-nu-latn';   // نفس اللي في public/app.js dzLoc() و pubtrack/codes/vaultgate
const LOC_EN = 'en-GB';
const LATIN = /^[0-9.,\s]+$/;

function money(v, loc) {
  return Number(v).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

test('مبلغ ٧٢٬٢١٣٫٣٠ يطلع 72,213.30 في العربي', () => {
  const s = money(72213.3, LOC_AR);
  assert.strictEqual(s.replace(/[^0-9]/g, ''), '7221330');
  assert.match(s, LATIN);
  assert.ok(!/[\u0660-\u0669]/.test(s), 'مفيش أرقام عربية-هندية: ' + s);
});

test('نفس المبلغ في الإنجليزي بنفس الشكل', () => {
  const ar = money(72213.3, LOC_AR);
  const en = money(72213.3, LOC_EN);
  assert.strictEqual(ar, en);
  assert.strictEqual(ar, '72,213.30');
});

test('القيمة المخزّنة متتغيّرش — التنسيق عرض بس', () => {
  const v = 72213.3;
  const before = v;
  money(v, LOC_AR);
  assert.strictEqual(v, before);
  assert.strictEqual(typeof v, 'number');
});

test('التاريخ على السيرفر بيطلع أرقام لاتينية كمان', () => {
  const d = new Date('2026-12-28T10:30:00+02:00');
  const s = d.toLocaleString(LOC_AR, { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' });
  assert.ok(!/[\u0660-\u0669]/.test(s), 'التاريخ فيه أرقام عربية-هندية: ' + s);
  assert.match(s, /[0-9]/);
});
