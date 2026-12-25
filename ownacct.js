'use strict';
// UI-114: اعتماد حساب صرف مالك العربية بموافقتين من شخصين مختلفين.
// الحساب بيتسجل بـactive=0 وapproved_by = أول موافق، ومابيتفعّلش غير لما شخص تاني يوافق.
function needsSecond(row) { return !!row && Number(row.active) === 0 && !row.approved_by2; }
function canSecondApprove(row, username) {
  if (!row) return { ok: false, why: 'الحساب غير موجود' };
  if (row.approved_by2) return { ok: false, why: 'الحساب معتمد بالفعل' };
  const u = String(username || '').trim();
  if (!u) return { ok: false, why: 'مستخدم غير معروف' };
  if (String(row.approved_by || '').trim() === u) return { ok: false, why: 'الموافقة التانية لازم تكون من شخص مختلف عن اللي سجّل الحساب' };
  return { ok: true };
}
module.exports = { needsSecond, canSecondApprove };
