'use strict';
// بند 479 (2026-12-17، قرار محمد عبر main): حذف أو تعطيل حساب لازم يلغي كل توكناته وجلساته في نفس اللحظة.
// قبل كده المسارات كانت بتعمل DELETE FROM sessions بس، وتوكنات التحديث (auth_tokens) كانت بتفضل شغالة.
function killAll(D, userId, why) {
  const uid = Number(userId);
  if (!uid) return { sessions: 0, tokens: 0 };
  let s = 0, t = 0;
  try { s = D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(uid).changes; } catch (e) {}
  try { t = require('./authtok').revokeAll(uid); } catch (e) {}
  try { D.audit('النظام', 'session_kill', 'users', String(uid), { sessions: s, tokens: t, why: why || null }); } catch (e) {}
  return { sessions: s, tokens: t };
}
module.exports = { killAll };
