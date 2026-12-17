'use strict';
// logingate.js — حارس دخول واحد لكل مسارات الدخول.
// موديول مستقل: مفيش require لأي حاجة من التطبيق. كل التبعيات بتيجي من بره (حقن).
// الفكرة: ٨ مسارات دخول كانت كل واحدة بتنفذ نسخة من نفس الفحوصات، وكل نسخة ناقصة حاجة.
// الحارس بيحسب قرار واحد بالعشره فحوصات، والمسار بيسأله قبل ما يفتح جلسة.
//
// الاستخدام:
//   const gate = require('./logingate').create({ mode, enforcePaths, deps });
//   const v = gate.evaluate({ u, did, req, ip, path, cred });
//   gate.assert({ ... });   // بيرمي GateError(code,status) لو enforce والسماح مرفوض
//
// cred = { primary: 'password'|'email_code'|'passkey'|'google',
//          second: ['totp'|'trusted_device'|'email_code'|'passkey'],
//          secondRequired: true|false }

const MODES = ['off', 'monitor', 'enforce'];
const PRIMARY = ['password', 'email_code', 'passkey', 'google'];
const SECOND = ['totp', 'trusted_device', 'email_code', 'passkey'];

class GateError extends Error {
  constructor(code, status, message) {
    super(message || code);
    this.name = 'GateError';
    this.code = code;
    this.status = status || 403;
  }
}

function create(opts) {
  const o = opts || {};
  const mode = MODES.indexOf(o.mode) >= 0 ? o.mode : 'monitor';
  const enforcePaths = Array.isArray(o.enforcePaths) ? o.enforcePaths.slice() : null;
  const deps = o.deps || {};
  const audit = typeof deps.audit === 'function' ? deps.audit : function () {};
  const now = typeof deps.now === 'function' ? deps.now : function () { return Date.now(); };

  // أي تبع بيرمي استثناء = رفض مقفول (fail-closed)، وبيتسجل باسمه.
  function call(name, fn) {
    try { return { ok: true, value: fn() }; } catch (e) { return { ok: false, error: name }; }
  }

  function enforced(path) {
    if (mode === 'off') return false;
    if (mode === 'monitor') return false;
    if (!enforcePaths) return true;
    return enforcePaths.indexOf(path) >= 0;
  }

  function evaluate(ctx) {
    const c = ctx || {};
    const u = c.u || null;
    const cred = c.cred || {};
    const checks = [];
    const add = function (name, code, status, message) {
      checks.push({ name: name, pass: !code, code: code || null, status: code ? (status || 403) : 0, message: message || null });
    };

    // ١ active
    if (!u || !(u.active === 1 || u.active === true)) add('active', 'account_disabled', 403, 'الحساب معطّل');
    else add('active', null);

    // ٢ blockReason — وقف الشريك/البوابة/الحساب
    if (typeof deps.loginBlockReason !== 'function') add('blockReason', 'gate_misconfigured', 500, 'loginBlockReason مش محقون');
    else {
      const r = call('blockReason', function () { return deps.loginBlockReason(u); });
      if (!r.ok) add('blockReason', 'blockReason_check_failed', 403);
      else add('blockReason', r.value ? 'partner_blocked' : null, 403, r.value || null);
    }

    // ٣ lockdown — قفل الطوارئ، والمالك مستثنى
    if (typeof deps.lockdownOn !== 'function' || typeof deps.isLockOwner !== 'function') add('lockdown', 'gate_misconfigured', 500, 'lockdownOn/isLockOwner مش محقونين');
    else {
      const lk = call('lockdownOn', function () { return !!deps.lockdownOn(); });
      if (!lk.ok) add('lockdown', 'lockdown_check_failed', 503);
      else if (!lk.value) add('lockdown', null);
      else {
        const own = call('isLockOwner', function () { return !!deps.isLockOwner(u); });
        if (!own.ok) add('lockdown', 'lockdown_check_failed', 503);
        else add('lockdown', own.value ? null : 'lockdown', 503, 'النظام في وضع الإغلاق الطارئ');
      }
    }

    // ٤ wrongApp — حساب في تطبيق غلط
    if (typeof deps.wrongApp !== 'function') add('wrongApp', 'gate_misconfigured', 500, 'wrongApp مش محقون');
    else {
      const r = call('wrongApp', function () { return deps.wrongApp(c.req, u); });
      if (!r.ok) add('wrongApp', 'wrongApp_check_failed', 403);
      else add('wrongApp', r.value ? 'wrong_app' : null, 403, r.value || null);
    }

    // ٥ isBlocked — الجهاز محظور
    if (typeof deps.isBlocked !== 'function') add('isBlocked', 'gate_misconfigured', 500, 'isBlocked مش محقون');
    else {
      const r = call('isBlocked', function () { return !!deps.isBlocked(u, c.did); });
      if (!r.ok) add('isBlocked', 'isBlocked_check_failed', 403);
      else add('isBlocked', r.value ? 'device_blocked' : null, 403);
    }

    // ٦ ownerGate — جهاز المالك لازم يكون معتمد
    if (typeof deps.ownerGate !== 'function') add('ownerGate', 'gate_misconfigured', 500, 'ownerGate مش محقون');
    else {
      const r = call('ownerGate', function () { return deps.ownerGate(u, c.did, (c.req && c.req.headers && c.req.headers['user-agent']) || '', c.ip); });
      if (!r.ok) add('ownerGate', 'ownerGate_check_failed', 403);
      else {
        const g = r.value || null;
        if (!g) add('ownerGate', null);
        else if (g.ok) add('ownerGate', null);
        else add('ownerGate', 'device_pending', 403, g.msg || null);
      }
    }

    // ٧ single_account — الجهاز مربوط بحساب تاني
    if (typeof deps.otherAccount !== 'function') add('single_account', 'gate_misconfigured', 500, 'otherAccount مش محقون');
    else {
      const r = call('single_account', function () { return deps.otherAccount(u, c.did); });
      if (!r.ok) add('single_account', 'single_account_check_failed', 403);
      else add('single_account', r.value ? 'device_other_account' : null, 403);
    }

    // ٨ العامل الأول — لازم المسار يعلن عامل دخول معروف (fail-closed)
    const prim = cred.primary || null;
    if (!prim || PRIMARY.indexOf(prim) < 0) add('primary', 'no_primary', 403, 'المسار مأعلنش عامل دخول معروف');
    else add('primary', null);

    // ٩ العامل التاني — مطلوب لما secondRequired
    const sec = Array.isArray(cred.second) ? cred.second.filter(function (x) { return SECOND.indexOf(x) >= 0; }) : [];
    if (cred.secondRequired === true && !sec.length) add('second', 'need_2fa', 403, 'محتاج عامل تحقق تاني');
    else add('second', null);

    // ١٠ العدّاد — محاولات كتير لنفس المستخدم/العنوان
    if (typeof deps.throttled !== 'function') add('throttle', 'gate_misconfigured', 500, 'throttled مش محقون');
    else {
      const r = call('throttle', function () { return !!deps.throttled(c.ip, u && u.username); });
      if (!r.ok) add('throttle', 'throttle_check_failed', 429);
      else add('throttle', r.value ? 'too_many_attempts' : null, 429);
    }

    const first = checks.filter(function (x) { return !x.pass; })[0] || null;
    return {
      allow: !first,
      code: first ? first.code : null,
      status: first ? first.status : 0,
      message: first ? first.message : null,
      checks: checks,
      mode: mode,
      path: c.path || '',
      at: now()
    };
  }

  // assert — القرار التنفيذي. في monitor بيسجل وميمنعش، في enforce بيرمي.
  function assert(ctx) {
    const v = evaluate(ctx);
    const p = (ctx && ctx.path) || '';
    if (v.allow) return v;
    if (!enforced(p)) {
      try { audit('logingate_would_block', { path: p, code: v.code, user: ctx && ctx.u && ctx.u.username, did: ctx && ctx.did, ip: ctx && ctx.ip }); } catch (e) {}
      return v;
    }
    try { audit('logingate_blocked', { path: p, code: v.code, user: ctx && ctx.u && ctx.u.username, did: ctx && ctx.did, ip: ctx && ctx.ip }); } catch (e) {}
    throw new GateError(v.code, v.status, v.message);
  }

  return { mode: mode, evaluate: evaluate, assert: assert, enforced: enforced };
}

module.exports = { create: create, GateError: GateError, MODES: MODES, PRIMARY: PRIMARY, SECOND: SECOND };
