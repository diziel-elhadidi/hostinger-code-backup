'use strict';
// moneyguard.js — 2026-12-17 (بند ٦، بعد قراءة db.js/portal.js/otp.js بعد دمج بند ٤٧)
// العيب: `expenses.amount` مش `imm` زي `custody.amount` و`tax_payments.amount`، ومفيش حارس على التعديل
// بعد الاعتماد (الحارس الوحيد كان على الحذف). يعني مصروف معتمد كان أي دور يقدر يغيّر مبلغه من الشاشة
// من غير أي اعتماد جديد. الملف ده بيحط القاعدة في دالة واحدة قابلة للاختبار.
const MONEY_FIELDS = ['amount', 'method', 'payee', 'ref_no', 'date', 'category'];
const LOCKED = ['معتمد', 'مدفوع'];

function expenseEditBlocked(ex, patch) {
  if (!ex) return null;
  const st = String(ex.status || '').trim();
  if (!LOCKED.includes(st)) return null;
  const keys = Object.keys(patch || {}).filter((k) => MONEY_FIELDS.includes(k));
  if (!keys.length) return null;
  return 'المصروف ' + st + ' ومينفعش يتعدل فيه: ' + keys.join('، ') + '. التصحيح بقرار جديد (إلغاء بسبب) مش بتعديل الصف.';
}


// 2026-12-17 (قرار main): العجز مال بيتحرك من جيب حد — عجز اتقرر فيه مينفعش يتعدل مبلغه أو طرفه أو تاريخه.
// التصحيح بقرار إلغاء بسبب، مش بتعديل الصف.
const SHORTAGE_MONEY_FIELDS = ['claim', 'c_amount', 's_amount', 'qty', 'date', 'operation'];
const SHORTAGE_DECIDED = ['معتمد', 'مرفوض', 'ملغى', 'مسدد'];

function shortageEditBlocked(ex, patch) {
  if (!ex) return null;
  const st = String(ex.status || '').trim();
  if (!SHORTAGE_DECIDED.includes(st)) return null;
  const keys = Object.keys(patch || {}).filter((k) => SHORTAGE_MONEY_FIELDS.includes(k));
  if (!keys.length) return null;
  return 'العجز ' + st + ' ومينفعش يتعدل فيه: ' + keys.join('، ') + '. التصحيح بقرار إلغاء بسبب مش بتعديل الصف.';
}

module.exports = { expenseEditBlocked, shortageEditBlocked, MONEY_FIELDS, SHORTAGE_MONEY_FIELDS, LOCKED, SHORTAGE_DECIDED };
