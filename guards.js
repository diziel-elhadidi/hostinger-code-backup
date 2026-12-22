'use strict';
// بند 477 (2026-12-17، قرار محمد عبر main): كل مسار دخول يمرّ بحارس واحد.
// الترتيب والرسائل منقولين من المسارات المتفرقة (server.js/emailauth.js/onboard.js/webauthn.js).
// القفل الطارئ افتراضيًا بيقرأ sys_flags بنفسه وisOwner من backupx — ممنوع أي مسار يتخطاه بالسهو.
// بيرجّع null = مسموح، أو { status, action, msg, notify, need_device_code } = مرفوض.
function defaultLockdownOn() {
  const r = require('./db').db.prepare("SELECT v FROM sys_flags WHERE k='lockdown'").get();
  return !!(r && r.v === '1');
}
function defaultIsLockOwner(u) {
  try { return !!u && require('./backupx').isOwner(u); } catch (e) { return false; }
}
function loginGuard(u, ctx, deps) {
  const d = deps || {};
  const D = d.D || require('./db');
  const DV = d.DV || require('./devices');
  const PG = d.PG || require('./partnergrants');
  const PT = d.PT || require('./portal');
  const OB = d.OB || require('./onboard');
  const lockdownOn = d.lockdownOn || defaultLockdownOn;
  const isLockOwner = d.isLockOwner || defaultIsLockOwner;
  const wrongApp = d.wrongApp || (() => null);
  const did = ctx && ctx.did, ua = ctx && ctx.ua, ip = ctx && ctx.ip, code = ctx && ctx.device_code, isAgent = !!(ctx && ctx.agent);
  if (!u) return null;

  const wa = wrongApp(ctx && ctx.req, u);
  if (wa) return { status: 403, action: 'login_wrong_app', msg: (wa && wa.error) || 'الحساب ده مش على التطبيق ده.', extra: wa };

  if (lockdownOn() && !isLockOwner(u)) return { status: 503, action: 'login_blocked_lockdown', msg: 'النظام في وضع الإغلاق الطارئ حالياً. الدخول متوقف مؤقتاً، تواصل مع الإدارة.' };

  if (DV.isBlocked(u.id, did)) return { status: 403, action: 'login_blocked_device', msg: 'الجهاز ده محظور من حسابك. تواصل مع الإدارة.' };

  const og = DV.ownerGate(u, did, ua, ip, String(code || ''), isAgent);   // بند 454: نفس اتفاقية X-Actor
  if (og && !og.ok) {
    return { status: 403, action: og.action, msg: og.msg, notify: !!og.notify, need_device_code: !!og.need_device_code };
  }

  if (D.getSettings().device_single_account === true) {
    const oa = DV.otherAccount(u.id, did);
    if (oa) return { status: 403, action: 'login_device_other_account', msg: 'الجهاز ده مستخدم بحساب تاني حاليًا. سجّل خروج من الحساب التاني أو كلم مدير النظام.', extra: { other: oa } };
  }

  const blk = PG.loginBlockReason(u) || PT.loginBlockReason(u) || (!u.active ? (OB.loginBlockReason(u) || 'الحساب معطّل. تواصل مع الشركة.') : null);
  if (blk) return { status: 403, action: null, msg: blk };   // زي الأصل: وقف الشريك/الحساب المعطّل ما كانش بيكتب سطر تدقيق

  return og && og.ok ? { status: 0, action: og.action, msg: og.msg || null } : null;
}
// UJ-AUTH-05 (2026-12-22): منطق التحقق انتقل لوحدة مستقلة بدون db (verifygate.js) — مصدر واحد وبيتختبر لوحده.
// التحقق لا يمنع الدخول — يمنع العمليات الحساسة بس.
const VG = require('./verifygate');
const VERIFY_SENSITIVE = VG.VERIFY_SENSITIVE;
const VERIFY_MSG = VG.VERIFY_MSG;
const isVerified = VG.isVerified;
const verifyGate = VG.verifyGate;

module.exports = { loginGuard, verifyGate, isVerified, VERIFY_MSG, defaultLockdownOn, defaultIsLockOwner };
