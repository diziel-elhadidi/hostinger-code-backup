'use strict';
// moneyconfirm.js — بند ٤٦٤ (١٧ ديسمبر ٢٠٢٦): تأكيد إضافي للسداد فوق ٥٠ ألف + الحساب البنكي الجديد.
// القاعدة في مكان واحد وقابلة للاختبار من غير قاعدة بيانات: السقف، وعمر الحساب، ومين يحق له التأكيد التاني.
// مفيش صلاحيات جديدة هنا: قايمة المعتمدين بتتقرا من moneyroles.APPROVE عند الربط.

const DEFAULTS = { threshold: 50000, newAccountDays: 7 };

const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
function num(v, fallback) {
  if (v == null || v === '') return fallback;
  const n = NI.toNum(v);   // أرقام عربية/فواصل: «٥٠٬٠٠٠» = 50000، مش fallback
  return (n != null && n >= 0) ? n : fallback;
}

// سقف التأكيد الإضافي. غياب الإعداد = 50000. صفر صريح = البند مقفول (مفيش تأكيد إضافي).
function thresholdOf(settings) {
  const s = settings || {};
  return num(s.money_confirm_threshold, DEFAULTS.threshold);
}

// عمر الحساب بالأيام اللي بعده الحساب بيتحسب «جديد أو متغيّر».
function newAccountDays(settings) {
  const s = settings || {};
  const v = num(s.money_new_account_days, DEFAULTS.newAccountDays);
  return v > 0 ? v : DEFAULTS.newAccountDays;
}

// الحساب جديد أو اتغيّر؟  changedAt = تاريخ إنشاء/تعديل رقم الحساب (ISO أو Date). lastUsedAccountNo = آخر حساب استُخدم لنفس الطرف.
function isNewOrChangedAccount({ changedAt, accountNo, lastUsedAccountNo, now, days }) {
  const d = days > 0 ? days : DEFAULTS.newAccountDays;
  const t = changedAt ? new Date(changedAt).getTime() : NaN;
  const n = now ? new Date(now).getTime() : Date.now();
  if (Number.isFinite(t) && (n - t) <= d * 86400000) return { isNew: true, reason: 'account_new' };
  const a = accountNo == null ? '' : String(accountNo).trim();
  const b = lastUsedAccountNo == null ? '' : String(lastUsedAccountNo).trim();
  if (a && b && a !== b) return { isNew: true, reason: 'account_changed' };
  return { isNew: false, reason: null };
}

// القرار: الحركة محتاجة تأكيد تاني؟
function needsSecondConfirm({ amount, threshold, isNewAccount }) {
  const amt = Number(amount) || 0;
  const thr = num(threshold, DEFAULTS.threshold);
  const overThreshold = thr > 0 && amt >= thr;
  if (overThreshold && isNewAccount) return { needed: true, reason: 'both' };
  if (overThreshold) return { needed: true, reason: 'above_threshold' };
  if (isNewAccount) return { needed: true, reason: 'new_account' };
  return { needed: false, reason: null };
}

// مين يحق له التأكيد التاني: دور معتمد، وغير المنشئ، وغير أول من أكّد/وقّع.
function mayConfirm({ confirmer, role, requester, firstSigners, approveRoles }) {
  const who = String(confirmer == null ? '' : confirmer).trim();
  if (!who) return { ok: false, reason: 'no_user', msg: 'يجب أن يكون المستخدم معروفاً حتى يؤكّد.' };
  const roles = Array.isArray(approveRoles) && approveRoles.length ? approveRoles : ['admin', 'acc_mgr', 'fin_mgr'];
  if (!roles.includes(String(role == null ? '' : role).trim())) return { ok: false, reason: 'role', msg: 'التأكيد التاني لدور مالي معتمد بس.' };
  if (String(requester || '').trim() === who) return { ok: false, reason: 'same_as_requester', msg: 'التأكيد الثاني يجب أن يكون من شخص آخر — من طلب ليس من يؤكّد.' };
  const signers = (Array.isArray(firstSigners) ? firstSigners : []).map((x) => String(x || '').trim()).filter(Boolean);
  if (signers.includes(who)) return { ok: false, reason: 'same_as_signer', msg: 'من وقّع/أكّد أول مرة ليس من يؤكّد ثانياً.' };
  return { ok: true, reason: null, msg: null };
}

module.exports = { DEFAULTS, thresholdOf, newAccountDays, isNewOrChangedAccount, needsSecondConfirm, mayConfirm };
