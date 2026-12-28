'use strict';
// moneyvis.js — 2026-12-28
// قاعدة محمد (282503566 · 282504693 · استثناء 282507354):
//   اللي بيدفع الفلوس هو اللي يشوفها · واللي عليه مديونية أو ليه فلوس يشوف رقمه هو
//   · ومحدش يشوف حساب حد تاني · إلا مسؤول الحسابات المعني بالطرف ده أو اللي معاه صلاحية المدفوعات
//   · وديزل (محمد والإدارة المالية) تشوف الكل · والفحص على السيرفر مش في الواجهة.
//
// مصدر واحد: كل حقل مالي في meta.js بيحمل فئة mny، والفئة هي اللي بتحدد مين يشوفه.
// الحارس في test/money-visibility-matrix.test.js بيفشّل البناء لو أي حقل money/pct من غير فئة.
// ============================================================================
const M = require('./meta');

// مين يشوف كل فئة (قبل فحص الصف)
const BY_CLASS = {
  diesel: ['admin', 'executive', 'fin_mgr'],
  client: ['admin', 'executive', 'fin_mgr', 'accountant', 'sales'],
  supplier: ['admin', 'executive', 'fin_mgr', 'operations', 'accountant'],   // + الحسابات (قرار محمد 282541444: ناولون العربية كامل)
  party: ['admin', 'executive', 'fin_mgr', 'accountant'],
  custody: ['admin', 'executive', 'fin_mgr', 'accountant'],
};
const TOP = ['admin', 'executive', 'fin_mgr'];

const isMoneyField = (f) => !!f && (f.t === 'money' || f.t === 'pct');
const roleOf = (u) => String((u && (u.role_full || u.role)) || '');

function partyOf(row, ctx) {
  if (!row) return null;
  if (row.sales_emp || row.acc_emp) return row;   // الصف نفسه بيحمل المسؤول (بعض الكيانات بتنسخه)
  const code = row.client || row.party || row.supplier || row.owner || null;
  if (!code) return null;
  if (ctx && ctx.party && ctx.party.code === code) return ctx.party;
  try { const c = ctx && ctx.c; if (c && c.maps && c.maps.par) return c.maps.par.get(code) || null; } catch (e) { }
  return null;
}
function ownClient(u, row, ctx) {
  const p = partyOf(row, ctx); if (!p) return false;
  const emp = String((u && u.employee) || '');
  return !!emp && String(p.sales_emp || '') === emp;
}
function custodyOwn(u, row, ctx) {
  const p = partyOf(row, ctx); if (!p) return false;
  const me = String((u && (u.party || u.party_code)) || '');
  return !!me && me === String(p.code);
}
// 2026-12-28 (قرار main): الطرف اللي مش مسند لأي محاسب ما يشوفوش غير الإدارة المالية - الافتراضي الآمن هو المنع.
function accountantOwns(u, row, ctx) {
  const p = partyOf(row, ctx);
  const emp = String((u && u.employee) || '');
  if (!p || !emp) return false;
  return String(p.acc_emp || '') === emp;
}

function allowed(u, f, row, ctx) {
  if (!u || u.id == null) return true;   // وظايف النظام (بلا مستخدم)
  if (!isMoneyField(f)) return true;
  const role = roleOf(u);
  if ((f.not || []).includes(role)) return false;   // منع صريح على الحقل (زي not:['executive'] على نولون العميل)
  if (!role) return false;
  if (role === 'reviewer') return true;
  const cls = f.mny || null;
  if (!cls || !BY_CLASS[cls]) return false;
  if (TOP.includes(role)) return true;
  if (!BY_CLASS[cls].includes(role)) return (f.see || []).includes(role);   // منح صريح على الحقل
  if (row && cls === 'client' && role === 'sales') return ownClient(u, row, ctx);
  if (row && cls === 'custody') return custodyOwn(u, row, ctx);
  if (row && cls === 'party' && role === 'accountant') return accountantOwns(u, row, ctx);
  return true;
}

module.exports = { isMoneyField, allowed, BY_CLASS, partyOf };
