'use strict';
// breakglass.js — شرط استخدام مسار الطوارئ (قرار main 2026-12-17):
//  1) الحساب لازم يكون موجود **قبل** ما العلم يتفعّل (يعني قبل تشغيل العملية اللي شايلة العلم).
//  2) الحساب لازم يكون مفعّل عليه مصادق (totp_enabled=1).
//  3) كل محاولة — نجحت أو اترفضت — بتتكتب في التدقيق باسم المستخدم والـIP والسبب.
// مفيش كتابة على القاعدة هنا غير سطر التدقيق.
const D = require('./db');

const flags = () => ({
  breakglass: process.env.DIZIEL_BREAKGLASS === '1',
  emergency_code: String(process.env.DIZIEL_EMERGENCY_CODE || '').length >= 16,
  otp_echo: !!process.env.DIZIEL_OTP_ECHO_FILE,
});

const processStartedAt = () => Date.now() - Math.round(process.uptime() * 1000);

const audit = (action, u, extra) => {
  try { D.audit(u && u.username, action, 'users', u && u.username, Object.assign({}, extra)); } catch (e) {}
};

function allow(u, ip, kind) {
  const f = flags();
  if (!f.breakglass && !f.emergency_code) return { ok: false, reason: 'flag_off' };
  if (!u) return { ok: false, reason: 'no_user' };
  const started = processStartedAt();
  const created = Date.parse(String((u && u.created_at) || '')) || 0;
  if (!created) { audit('breakglass_refused', u, { ip, kind, reason: 'no_created_at' }); return { ok: false, reason: 'no_created_at' }; }
  if (created >= started) { audit('breakglass_refused', u, { ip, kind, reason: 'account_created_after_enable', created_at: new Date(created).toISOString(), process_started_at: new Date(started).toISOString() }); return { ok: false, reason: 'account_created_after_enable' }; }
  if (!u.totp_enabled) { audit('breakglass_refused', u, { ip, kind, reason: 'no_authenticator' }); return { ok: false, reason: 'no_authenticator' }; }
  audit('breakglass_use', u, { ip, kind, created_at: new Date(created).toISOString(), process_started_at: new Date(started).toISOString() });
  return { ok: true };
}

module.exports = { allow, flags, processStartedAt };
