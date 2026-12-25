'use strict';
// prepodgate.js — SUPPLIER-PREPOD-FAILOPEN (2026-12-25)
//
// العيب: server.js كان بيستدعي collect.supplierPayBlock جوه try/catch بيرجّع
// `{ blocked: false }` لو الاستدعاء رمى — يعني بوابة منع صرف مستحقات المورد قبل
// إثبات التسليم كانت **بتفتح** عند العطل. البوابة اللي بتقفل عند العطل هي اللي بتحمي،
// واللي بتفتح عند العطل مالهاش لازمة.
//
// القاعدة هنا: أي فشل في الفحص = **موقوف** + سبب واضح للمستخدم + سطر تدقيق بالخطأ.
// الاستثناء الوحيد الموجود أصلاً (boss + سبب مكتوب) لسه شغّال زي ما هو في server.js.
const D = require('./db');

const WHY = 'تعذّر فحص إثبات التسليم قبل صرف مستحقات المورد. الصرف موقوف لحد ما الفحص يرجع يشتغل.';

function check(op, u) {
  try {
    return require('./collect').supplierPayBlock(op);
  } catch (e) {
    const msg = String((e && e.message) || e || '').slice(0, 300);
    try {
      D.audit((u && u.username) || 'system', 'supplier_prepod_gate_error', 'ledger', String((op && op.code) || ''), { err: msg, fail_closed: true });
    } catch (er) { /* التدقيق مايوقفش الرفض */ }
    return { blocked: true, why: WHY, fail_closed: true, error: msg };
  }
}

module.exports = { check, WHY };
