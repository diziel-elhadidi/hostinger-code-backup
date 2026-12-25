'use strict';
// reviewgate.js — SEC-REVIEWER-GATE-BYPASS (2026-12-25، أمر محمد 253221122)
// بوابة واحدة لدور المراجع المستقل (بند ٣٨٠) وحسابات مراجعة المتاجر (Google Play).
// المشكلة اللي بتحلها: البوابة كانت سطر جوه apiInner بعد ٧٤ راوتر موديول، فمسارات كتابة
// (links · weigh · agreements · truck-licences · agent-targets · staff) كانت بتعدّيها.
// القاعدة: القراءة مسموحة، وأي ميثود تاني ممنوع، ما عدا مسارات الجلسة والحساب الشخصي.
const MESSAGE = 'حساب مراجعة للقراءة فقط — ممنوع أي تعديل';
const NAME_RE = /^(play|google)[.-]review/i;

// مسارات مسموحة لحساب المراجعة وهي مش GET: الجلسة والحساب الشخصي بس (مفيش كتابة بيانات فيها).
// سبب وجودها هنا: بعد نقل البوابة لأول apiInner، بقى من غيرها الحساب مايقدرش يدخل تاني ولا
// يجدّد توكن ولا يفعّل المصادق. قبل النقل كان ٢fa/password مقفولين عليه (قفل ذاتي) — ده اتصلّح بالمناسبة.
const EXEMPT = new Set(['login', 'google', 'logout', 'refresh', 'revoke', 'auth', 'webauthn', '2fa', 'password', 'phone-verify', 'pwreset', 'owner-recovery']);

function isReviewer(u) {
  return !!u && String(u.role || '') === 'reviewer';
}

// حساب مراجعة المتاجر: الاسم يبدأ بـ play-review / google-review، وعليه علامة review_account=1.
// العلامة بتتقرا من قاعدة البيانات زي ما كانت في server.js (مش من الكائن الممرر).
function isPlayReview(u, db) {
  if (!u || u.id == null) return false;
  if (!NAME_RE.test(String(u.username || ''))) return false;
  try {
    const D = db || require('./db');
    const r = D.db.prepare('SELECT COALESCE(review_account,0) AS r FROM users WHERE id=?').get(u.id);
    return !!(r && r.r);
  } catch (e) { return false; }
}

function readOnlyAccount(u, db) { return isReviewer(u) || isPlayReview(u, db); }

// blocks(u, method, p) — true يعني ارفض بـ403.
function blocks(u, method, p, db) {
  if (!u) return false;
  if (String(method || '').toUpperCase() === 'GET') return false;
  if (EXEMPT.has(String((p && p[0]) || ''))) return false;
  return readOnlyAccount(u, db);
}

module.exports = { MESSAGE, NAME_RE, EXEMPT, isReviewer, isPlayReview, readOnlyAccount, blocks };
