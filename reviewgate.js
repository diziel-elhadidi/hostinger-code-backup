'use strict';
// reviewgate.js — SEC-REVIEWER-GATE-BYPASS (2026-12-25، أمر محمد 253221122)
// بوابة مبكرة لدور المراجع المستقل (بند ٣٨٠)، بتتنادى أول apiInner قبل أي راوت موديول.
// المشكلة اللي بتحلها: البوابة كانت سطر عند server.js بعد ٧٤ راوتر، فمسارات كتابة
// (links · weigh · agreements · truck-licences · agent-targets · staff) كانت بتعدّيها.
// قرار محمد (عبر main، ٢٥ ديسمبر): حسابات مراجعة المتاجر (_playReview) مابتتوسّعش ومابتتقدّمش —
// فاضلة في مكانها القديم جوه apiInner بعد الراوترات، عشان مراجعة Google Play تمشي مسار التطبيق كامل.
const MESSAGE = 'حساب مراجعة للقراءة فقط — ممنوع أي تعديل';
const NAME_RE = /^(play|google)[.-]review/i;

// مسارات مسموحة لحساب المراجع وهي مش GET: الجلسة والحساب الشخصي بس (مفيش كتابة بيانات فيها).
// من غيرها الحساب مايقدرش يدخل تاني ولا يجدّد توكن ولا يفعّل المصادق.
const EXEMPT = new Set(['login', 'google', 'logout', 'refresh', 'revoke', 'auth', 'webauthn', '2fa', 'password', 'phone-verify', 'pwreset', 'owner-recovery']);

function isReviewer(u) {
  return require('./reviewmode').roleOk(u);   // REVIEW-GATE-KEY: مصدر واحد للدور
}

// بوابة المراجع المستقل: بتتنادى من server.js أول apiInner. دور reviewer بس.
function blocks(u, method, p) {
  if (!isReviewer(u)) return false;
  if (String(method || '').toUpperCase() === 'GET') return false;
  if (EXEMPT.has(String((p && p[0]) || ''))) return false;
  return true;
}

// حساب مراجعة المتاجر: الاسم يبدأ بـ play-review / google-review، وعليه علامة review_account=1.
// نفس المنطق اللي في server.js (سطر _playReview) — موجود هنا للاختبار وللتوثيق، مش بوابة مبكرة.
function isPlayReview(u, db) {
  if (!u || u.id == null) return false;
  if (!NAME_RE.test(String(u.username || ''))) return false;
  try {
    const D = db || require('./db');
    const r = D.db.prepare('SELECT COALESCE(review_account,0) AS r FROM users WHERE id=?').get(u.id);
    return !!(r && r.r);
  } catch (e) { return false; }
}

module.exports = { MESSAGE, NAME_RE, EXEMPT, isReviewer, isPlayReview, blocks };
