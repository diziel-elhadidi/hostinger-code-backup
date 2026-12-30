'use strict';
// fastlogin.js — 2026-12-17 (قرار main): DIZIEL_TEST_FAST_LOGIN كان بيسمح بتخطي كلمة السر في الاعتمادات المالية.
// القاعدة الجديدة: وجود المتغير في أي بيئة = الاعتماد المالي مرفوض. الأرخص إننا نقفل بدل ما نعتمد على تنبيه.
function guardMoney() {
  if (process.env.DIZIEL_TEST_FAST_LOGIN !== undefined && String(process.env.DIZIEL_TEST_FAST_LOGIN) !== '') {
    const e = new Error('DIZIEL_TEST_FAST_LOGIN موجود في بيئة التشغيل — الاعتماد المالي مقفول. شيل المتغير من إعدادات البيئة.');
    e.status = 403; e.code = 'FASTLOGIN_MONEY_BLOCKED';
    throw e;
  }
}
module.exports = { guardMoney };
