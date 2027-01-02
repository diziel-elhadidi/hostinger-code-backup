"use strict";
// ============================================================================
// بند 338/339/340/341 — قرار محمد 2026-12-18 (عبر Main). مصدر واحد للقرارات الأربعة،
// عشان الفحص والاختبار يبقوا على دالة واحدة بدل نص متكرر في كذا ملف.
//   338: 2FA إجباري من أول دخول على الأدوار الحساسة، مفيش مهلة ٧ أيام.
//   339: الموظف بإيميل غير متحقق يتوقف لحد ما يتحقق (بكود على الإيميل).
//   340: عطل البريد → مفتاح otp_breakglass_until مؤقت (أقصاه ٦ ساعات) بدل تعطيل staff_login_otp للأبد.
//   341: TOTP للأدوار الحساسة بس، مش للكل.
// ============================================================================
const M = require("./meta");

// نفس تعريف twofa.js بالكود مش بالاسم: أي دور عنده create/update/delete على كيان مالي، أو بيدير المستخدمين.
// بند 341: دور الـIT بيدير الأمان والصلاحيات، فإجباري عليه هو كمان حتى لو مش بيكتب على كيان مالي.
const EXTRA_SENSITIVE = ["it"];
const MONEY_ENTITIES = ["ledger", "custody", "tax_payments", "rent_bills", "expenses", "shortages"];
function isSensitive(role) {
  const r = String(role || "");
  if (r === "admin") return true;
  if (r === "seed") return false;   // دور الزرع مش بيدير مستخدمين ولا إعدادات — مش حساس
  if (EXTRA_SENSITIVE.includes(r)) return true;
  for (const k of MONEY_ENTITIES) {
    const e = M.entities[k];
    if (!e) continue;
    for (const f of ["create", "update", "delete"]) if ((e[f] || []).includes(r)) return true;
  }
  return false;
}

// 341: قايمة الإجبار بتتفلتر على الأدوار الحساسة. الإعداد المخزّن مش قادر يوسّعها.
function onlySensitive(list) { return (list || []).filter(isSensitive); }

// 338: مفيش مهلة على دور حساس — الفرض من أول دخول.
function graceDaysFor(role, days) { return isSensitive(role) ? 0 : (Number(days) || 0); }

// قرار واحد: هل 2FA إجباري على الدور ده دلوقتي؟
function enforcedNow(role, o) {
  o = o || {};
  if (require('./reviewmode').isReviewBypass(o) || o.totp_enabled || o.owner) return false;   // REVIEW-GATE-KEY: نفس شرط الباب
  return isSensitive(role);   // 338/341: حساس = إجباري فورًا من أول دخول (مفيش مهلة ولا deadline) · مش حساس = اختياري دايمًا والإعداد المخزّن مش بيوسّعها
}

// 339: بوابة الإيميل. المالك وم حساب المراجعة معفيين (نفس استثناءات 2FA الموجودة).
const _owners = () => { try { return require("./backupx").ownerNames().map((x) => String(x).toLowerCase()); } catch (e) { return []; } };
function emailGate(u, owners) {
  if (!u) return { block: false };
  if (require('./reviewmode').isReviewBypass(u)) return { block: false };   // REVIEW-GATE-KEY: نفس شرط الباب
  const list = Array.isArray(owners) ? owners : _owners();
  if (list.includes(String(u.username || "").toLowerCase())) return { block: false, owner: true };
  const em = String(u.email || "").trim();
  if (!em) return { block: true, reason: "no_email", need_email: true };
  if (!u.email_verified) return { block: true, reason: "email_unverified", need_email: true };
  return { block: false };
}

// 340: مفتاح طوارئ مؤقت لعطل البريد — أقصاه ٦ ساعات، وذاتي الانتهاء.
const BG_MAX_MS = 6 * 3600 * 1000;
function breakglassActive(settings, now) {
  const v = settings && settings.otp_breakglass_until;
  if (!v) return false;
  const t = Date.parse(v);
  return isFinite(t) && t > (now || Date.now());
}
function setBreakglass(raw, now) {
  const n = now || Date.now();
  if (!raw) return { ok: true, iso: "" };
  const t = Date.parse(raw);
  if (!isFinite(t)) return { ok: false, error: "تاريخ ووقت غير صالح" };
  if (!(t > n)) return { ok: false, error: "يجب أن يكون في المستقبل" };
  if (t > n + BG_MAX_MS) return { ok: false, error: "أقصى مدة 6 ساعات" };
  return { ok: true, iso: new Date(t).toISOString() };
}

// 339 ترحيل: الإيميل بيتحقق بكود وصله فعلاً. اللي عنده دليل في التدقيق (كود اتبعت/اتأكد)
// بيتعلّم متحقق مرة واحدة عند النشر؛ اللي مفيش عنده دليل يفضل غير متحقق وبيتحقق عند أول دخول.
const EVIDENCE_ACTIONS = ["login_otp_sent", "login_email_added", "signup_email_verified"];
function verifyLegacyEmails(db) {
  const ph = EVIDENCE_ACTIONS.map(() => "?").join(",");
  const r = db.prepare(`UPDATE users SET email_verified=1 WHERE COALESCE(email_verified,0)=0 AND email LIKE ? AND username IN (SELECT user FROM audit WHERE action IN (${ph}))`).run("%@%", ...EVIDENCE_ACTIONS);
  return Number(r.changes || 0);
}

module.exports = { isSensitive, onlySensitive, graceDaysFor, enforcedNow, emailGate, breakglassActive, setBreakglass, verifyLegacyEmails, EVIDENCE_ACTIONS, BG_MAX_MS, MONEY_ENTITIES };
