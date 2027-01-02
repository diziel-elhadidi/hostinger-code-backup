'use strict';
// ============================================================================
// expenselimit.js — سقف اعتماد المصروف (قرار محمد ٢١ ديسمبر: ٥٬٠٠٠ ج) — بوابة واحدة
//
// EXPENSE-LIMIT-BYPASS-ON-APPROVE (٢ يناير ٢٠٢٧): السقف كان مطبّق على **الإنشاء** بس
// (server.js:5088 بيحوّل فوق السقف لـ«بانتظار الاعتماد»)، وبعدين الاعتماد (extras.js:403)
// والتعديل (server.js:5220) بيمشوا من غير ما يبصّوا للسقف ⇒ اللي فوق السقف بيعدّي من باب تاني.
// مسار بيراوغ السقف أخطر من سقف مش موجود، لأن اللي بيعدّي بيه بيفتكره محمي.
//
// الرقم نفسه ما اتغيّرش: من `settings.expense_approve_limit`، والافتراضي ٥٬٠٠٠.
// ============================================================================

const D = require('./db');

const DEFAULT_CAP = 5000;

function cap() {
  try {
    const v = Number((D.getSettings() || {}).expense_approve_limit);
    return Number.isFinite(v) && v >= 0 ? v : DEFAULT_CAP;
  } catch (e) { return DEFAULT_CAP; }
}

function amountOf(row) {
  const n = Number(row && row.amount);
  return Number.isFinite(n) ? n : 0;
}

// فوق السقف؟
function exceeds(amount) { return amountOf({ amount }) > cap(); }

function roleOf(u) {
  try { const v = require('./roles').view(u); return String((v && v.role) || (u && u.role) || ''); } catch (e) { return String((u && u.role) || ''); }
}
function isOwner(u) { try { return !!require('./itperms').isOwner(u); } catch (e) { return false; } }

// مين يقدر يعتمد فوق السقف: المالك · الأدمن · التنفيذي · المدير المالي
const ABOVE_ROLES = ['admin', 'executive', 'fin_mgr'];
function canApproveAbove(u) { return isOwner(u) || ABOVE_ROLES.includes(roleOf(u)); }

// قرار الاعتماد: { ok, above, cap, reason }
function checkApprove(row, u) {
  const amt = amountOf(row);
  const c = cap();
  if (!(amt > c)) return { ok: true, above: false, cap: c };
  if (canApproveAbove(u)) return { ok: true, above: true, cap: c, reason: 'فوق السقف — اعتماد ' + roleOf(u) };
  return { ok: false, above: true, cap: c, code: 'EXPENSE_ABOVE_CAP',
    message: 'المصروف ' + amt + ' ج فوق سقف الاعتماد (' + c + ' ج) — يعتمده المالك أو المدير المالي أو مدير النظام.' };
}

// قرار التعديل: لو المبلغ الجديد فوق السقف ومش من حد مخوّل ⇒ يتحوّل لـ«بانتظار الاعتماد»
// (مش رفض — نفس سلوك الإنشاء) ويرجّع الحالة الجديدة.
function applyEditLimit(row, patch, u) {
  const next = (patch && patch.amount != null) ? Number(patch.amount) : amountOf(row);
  const c = cap();
  if (!(Number.isFinite(next) && next > c)) return { patch, escalated: false, cap: c };
  const out = Object.assign({}, patch || {});
  if (canApproveAbove(u)) return { patch: out, escalated: false, cap: c, above: true };
  out.status = 'بانتظار الاعتماد';
  out.decision_note = 'فوق سقف اعتماد المصروف (' + c + ' ج) — محتاج اعتماد مدير';
  return { patch: out, escalated: true, cap: c };
}

module.exports = { DEFAULT_CAP, cap, exceeds, roleOf, isOwner, canApproveAbove, ABOVE_ROLES, checkApprove, applyEditLimit };
