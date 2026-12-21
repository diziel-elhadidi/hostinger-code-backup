'use strict';
// moneyguard.js — 2026-12-17 (بند ٦، بعد قراءة db.js/portal.js/otp.js بعد دمج بند ٤٧)
// العيب: `expenses.amount` ليس `imm` مثل `custody.amount` و`tax_payments.amount`، ولا حارس على التعديل
// بعد الاعتماد (الحارس الوحيد كان على الحذف). أي مصروف معتمد كان أي دور يقدر أن يغيّر مبلغه من الشاشة
// من غير أي اعتماد جديد. الملف ده بيحط القاعدة في دالة واحدة قابلة للاختبار.
const MONEY_FIELDS = ['amount', 'method', 'payee', 'ref_no', 'date', 'category'];
const LOCKED = ['معتمد', 'مدفوع'];

function expenseEditBlocked(ex, patch) {
  if (!ex) return null;
  const st = String(ex.status || '').trim();
  if (!LOCKED.includes(st)) return null;
  const keys = Object.keys(patch || {}).filter((k) => MONEY_FIELDS.includes(k));
  if (!keys.length) return null;
  return 'المصروف ' + st + ' ومينفعش يتعدل فيه: ' + keys.join('، ') + '. يتم التصحيح بقرار جديد (إلغاء بسبب) لا بتعديل الصف.';
}


// 2026-12-17 (قرار main): العجز مال يتحرك من جيب أحد — عجز تقرر فيه لا يمكن تعديل مبلغه أو طرفه أو تاريخه.
// التصحيح بقرار إلغاء بسبب، لا بتعديل الصف.
const SHORTAGE_MONEY_FIELDS = ['claim', 'c_amount', 's_amount', 'qty', 'date', 'operation'];
const SHORTAGE_DECIDED = ['معتمد', 'مرفوض', 'ملغى', 'مسدد'];

function shortageEditBlocked(ex, patch) {
  if (!ex) return null;
  const st = String(ex.status || '').trim();
  if (!SHORTAGE_DECIDED.includes(st)) return null;
  const keys = Object.keys(patch || {}).filter((k) => SHORTAGE_MONEY_FIELDS.includes(k));
  if (!keys.length) return null;
  return 'العجز ' + st + ' ومينفعش يتعدل فيه: ' + keys.join('، ') + '. يتم التصحيح بقرار إلغاء بسبب لا بتعديل الصف.';
}

module.exports = { expenseEditBlocked, shortageEditBlocked, MONEY_FIELDS, SHORTAGE_MONEY_FIELDS, LOCKED, SHORTAGE_DECIDED };
