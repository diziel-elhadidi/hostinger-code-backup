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

  const blkSignup = OB.loginBlockReason(u);
  const blk = PG.loginBlockReason(u) || PT.loginBlockReason(u) || blkSignup || (!u.active ? 'الحساب موقوف حالياً، فمش هينفع تدخل. لو لسه مسجّل جديد: استنى رسالة التفعيل من الشركة. لو حسابك قديم أو محتاج تفعيل: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.' : null);   // ٢٢ ديسمبر: منع طلب التسجيل المعلّق/المرفوض بيمشي على الحساب النشط كمان (كان جوه شرط !u.active فماكانش بيشتغل)
  if (blkSignup && u) { try { D.audit(String(u.username || '-').slice(0, 60), 'login_blocked_signup', 'users', String(u.id || ''), { role: u.role, msg: String(blkSignup).slice(0, 120) }); } catch (e) { } }   // ٢٢ ديسمبر: لو حد اتقفل نعرف ليه
  if (blk) return { status: 403, action: null, msg: blk };   // زي الأصل: وقف الشريك/الحساب المعطّل ما كانش بيكتب سطر تدقيق

  return og && og.ok ? { status: 0, action: og.action, msg: og.msg || null } : null;
}
// 2026-12-21 (قرار محمد عبر main): التحقق لا يمنع الدخول — يمنع العمليات الحساسة بس.
// «متحقق» = إيميل مؤكد أو موبايل مؤكد. غير كده: تحويل فلوس · صرف مورد · اعتماد/إقفال · تعديل مالي · صلاحيات.
// UJ-AUTH-05 (2026-12-22): الحاجز مش على أول مقطع بس. كل فعل حساس بيتطابق في مكانه في المسار
// (أول مقطع أو آخره: operations/OP-1/settle · ledger/5/approve · expenses/EX-1/pay)، والوحدات
// الحساسة كلها (caps · itperms · users · pricing · partnergrants) محجوزة لأي كتابة.
// والحاجز نفسه بيتنادى أول سطر في موزّع /api في server.js، فمفيش راوت جديد بيعدّي بالسهو.
const VERIFY_SENSITIVE = {   // فعل حساس → الطرق اللي بتغيّر
  wallet: ['POST', 'PUT', 'DELETE'], payout: ['POST', 'PUT'], transfer: ['POST', 'PUT'],
  settle: ['POST', 'PUT'], unsettle: ['POST', 'PUT'],   // 2026-12-22: عكس التسوية نفس خطورتها
  approve: ['POST', 'PUT'], reject: ['POST', 'PUT'], close: ['POST', 'PUT'],
  pay: ['POST', 'PUT'], refund: ['POST', 'PUT'], writeoff: ['POST', 'PUT'],
  grant: ['POST', 'PUT', 'DELETE'], revoke: ['POST', 'PUT', 'DELETE'],
  void: ['POST', 'PUT', 'DELETE'],   // UJ-AUTH-05: إبطال مستند/دفعة زي التسوية
};
const VERIFY_MODULES = {   // شاشة كل كتابة فيها حساسة
  caps: ['POST', 'PUT', 'DELETE'], itperms: ['POST', 'PUT', 'DELETE'],
  users: ['POST', 'PUT', 'DELETE'], pricing: ['PUT'], partnergrants: ['POST', 'PUT', 'DELETE'],
};
// UJ-AUTH-08-2 (١ يناير ٢٠٢٧): تماثل الحارس. «قبول الربط» بيدّي حقوق على عربية/طرف/وكيل،
// وكان بيعدّي لغير المتحقق بينما رفضه واعتماده من بوابة الشريك محجوبين — نفس الفعل بحكمين.
// القاعدة: قرار الربط (قبول/رفض/إنهاء) محجوب في الاتجاهين، وطلب الربط نفسه (مش قرار) بيفضل مفتوح.
const VERIFY_MODULE_ACTIONS = {
  links: ['decide', 'accept', 'claim', 'end'],
};
const VERIFY_MSG = 'لازم تأكيد حسابك الأول (إيميل أو موبايل) قبل العملية دي. افتح «حسابي» واضغط «تأكيد الحساب».';
function isVerified(u) {
  if (!u) return true;
  return Number(u.email_verified) === 1 || Number(u.phone_verified) === 1;
}
function verifyGate(u, p, method) {
  // UJ-GUARD-NOUSER (٢٥ ديسمبر ٢٠٢٦): كان `if (!u ...) return null` — أي طلب من غير مستخدم
  // بيعدّي الحاجز. الحاجز بيتنادى في server.js:1357 قبل أي راوت وقبل حارس الدخول،
  // فطلب مجهول على شاشة محمية (caps/itperms/users/pricing/partnergrants) كان بيعدّي منه.
  // الرفض للمجهول على الشاشات بس. الأفعال الحساسة (approve/pay/settle...) فيها مسارات
  // عامة مقصودة (لينك اعتماد بالإيميل وwebhook دفع) — تتقرر بعد قايمة المسارات العامة.
  if (u && isVerified(u)) return null;
  const segs = (p || []).map((x) => String(x == null ? '' : x).trim().toLowerCase()).filter(Boolean);
  if (!segs.length) return null;
  const m = String(method || '').toUpperCase();
  const first = segs[0], last = segs[segs.length - 1];
  const act = (k) => Array.isArray(VERIFY_SENSITIVE[k]) && VERIFY_SENSITIVE[k].includes(m);
  const mod = (k) => Array.isArray(VERIFY_MODULES[k]) && VERIFY_MODULES[k].includes(m);
  if (!u) return mod(first) ? { need_verify: true, msg: VERIFY_MSG } : null;   // UJ-GUARD-NOUSER
  const modAct = (k) => Array.isArray(VERIFY_MODULE_ACTIONS[k]) && VERIFY_MODULE_ACTIONS[k].includes(last);
  const hit = mod(first) || act(first) || act(last) || modAct(first);
  return hit ? { need_verify: true, msg: VERIFY_MSG } : null;
}

module.exports = { loginGuard, verifyGate, isVerified, VERIFY_MSG, VERIFY_SENSITIVE, VERIFY_MODULES, VERIFY_MODULE_ACTIONS, defaultLockdownOn, defaultIsLockOwner };
