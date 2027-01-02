'use strict';
// ============================================================================
// reviewmode.js — مصدر واحد لباب حساب المراجعة (REVIEW-GATE-KEY · ٢ يناير ٢٠٢٧)
// ----------------------------------------------------------------------------
// المشكلة: التخطّي كان بيتفتح بمجرد `UPDATE users SET review_account=1` — تعديل صف واحد
//   بيفتح تخطّي كود الدخول + إعفاء من الـ2FA لأي دور غير مالي. مفيش نيّة في الإعدادات.
// الحل: الباب مقفول افتراضيًا. بيتفتح بس لو التلاتة مع بعض:
//   ١) الإعدادات: `review_mode` = 1 (أو true)
//   ٢) الحساب: `review_account` = 1
//   ٣) الدور: `reviewer` بس
// أي واحد ناقص ⇒ السلوك القديم بالظبط (كود الدخول والـ2FA مطلوبين زي أي حساب).
// ============================================================================
function D() { return require('./db'); }
const REVIEW_ROLES = ['reviewer'];
function on() {
  try {
    const s = D().getSettings() || {};
    const v = s.review_mode;
    return v === 1 || v === true || String(v).trim().toLowerCase() === '1' || String(v).trim().toLowerCase() === 'true';
  } catch (e) { return false; }
}
function roleOk(u) { return !!u && REVIEW_ROLES.includes(String(u.role || '').trim()); }
function isReviewBypass(u) { return !!u && !!u.review_account && roleOk(u) && on(); }
module.exports = { on, roleOk, isReviewBypass, REVIEW_ROLES };
