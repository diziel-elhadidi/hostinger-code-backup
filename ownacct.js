'use strict';
// UI-114 (قرار محمد ٢٥ ديسمبر + أمر-٢٧٧): اعتماد حساب صرف مالك العربية بموافقتين من شخصين مختلفين.
//   الموافقة التانية: محمد (المالك) بيعدّي من غير منحة، أو أي حد عنده منحة صريحة بالاسم على
//   الصلاحية owneracct:approve2 (بنفس آلية caps — مفيش جدول ولا عمود جديد للصلاحيات).
//   واللي سجّل الحساب يترفض دايمًا، حتى لو كان محمد نفسه — والشرط ده بيتحقق قبل شرط المالك.
const CAP = 'owneracct:approve2';
const CAP_LABEL = 'الموافقة التانية على حساب صرف مالك العربية (صلاحية شخصية — يمنحها المالك لشخص بالاسم)';

function needsSecond(row) { return !!row && Number(row.active) === 0 && !row.approved_by2; }

// isOwnerFn(u) بترجع true لو المستخدم هو المالك؛ hasCapFn(u) بترجع true لو عنده منحة الصلاحية.
function canSecondApprove(row, u, isOwnerFn, hasCapFn) {
  if (!row) return { ok: false, why: 'الحساب غير موجود' };
  if (row.approved_by2) return { ok: false, why: 'الحساب معتمد بالفعل' };
  const me = String((u && (u.username || u.name)) || '').trim().toLowerCase();
  if (!me) return { ok: false, why: 'مستخدم غير معروف' };
  const first = String(row.approved_by || '').trim().toLowerCase();
  if (first && first === me) return { ok: false, why: 'اللي سجّل الحساب ماينفعش يوافق عليه — لازم شخص تاني' };
  const owner = typeof isOwnerFn === 'function' ? !!isOwnerFn(u) : false;
  const has = typeof hasCapFn === 'function' ? !!hasCapFn(u) : false;
  if (!owner && !has) return { ok: false, why: 'الموافقة التانية للمالك أو لحد مصرّح له باسمه على ' + CAP };
  return { ok: true, via: owner ? 'owner' : 'grant' };
}

module.exports = { needsSecond, canSecondApprove, CAP, CAP_LABEL };
