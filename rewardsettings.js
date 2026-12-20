'use strict';
// إعدادات برنامج الإحالة — المفاتيح والتحقق في مكان واحد.
// بند UJ-RF-6: القيمة والسقف والمدة والصلاحية من الإعدادات، مش أرقام مكتوبة في الكود.
// من غير إعداد = «محتاج إعداد» (needs_setup + missing) — ومفيش رقم بيتخترع مكان القيمة الناقصة.
// الصرف (UJ-RF-5): رصيد دائن أو خصم على أول فاتورة — مفيش كاش، فمفيش قيمة تالتة للمفتاح ده.
const KEYS = ['rewards_enabled', 'reward_referral_value', 'reward_referee_value', 'reward_cap_egp', 'reward_expiry_days', 'reward_payout_mode'];
const NUM_KEYS = ['reward_referral_value', 'reward_referee_value', 'reward_cap_egp', 'reward_expiry_days'];
const MODES = ['credit', 'discount'];
const MAX_EGP = 100000;
const MAX_DAYS = 3650;

const isSet = (v) => v !== undefined && v !== null && String(v).trim() !== '';
function missing(S) { const s = S || {}; return NUM_KEYS.filter((k) => !isSet(s[k])); }
// «محتاج إعداد» = فيه مفتاح من مفاتيح المكافأة لسه مش متظبط. صفر متسجل بقرار من المالك = مقفول، مش ناقص.
function state(S) {
  const s = S || {}; const m = missing(s);
  return { enabled: s.rewards_enabled !== false, needs_setup: m.length > 0, missing: m, payout_mode: String(s.reward_payout_mode || 'credit') === 'discount' ? 'discount' : 'credit' };
}

function apply(u, b, D, bad, forbid, isOwner) {
  const done = [];
  const numIn = (raw) => (typeof raw === 'number' || (typeof raw === 'string' && String(raw).trim() !== '')) && Number.isFinite(+raw) ? +raw : NaN;
  const owner = (k) => { if (!isOwner(u)) { try { D.audit(u.username, 'reward_settings_denied', 'settings', k, { role: u.role }); } catch (e) {} throw forbid('قيم مكافآت الإحالة للمالك فقط: ' + k); } };
  if ('rewards_enabled' in b) {   // UJ-RF-10: مفتاح إيقاف البرنامج — يقف التسجيل والصرف، مش بيمسح حاجة
    const v = b.rewards_enabled === true || b.rewards_enabled === 1 || ['1', 'true', 'on', 'yes'].includes(String(b.rewards_enabled == null ? '' : b.rewards_enabled).trim().toLowerCase());
    D.setSetting('rewards_enabled', v); done.push('rewards_enabled');
  }
  for (const k of ['reward_referral_value', 'reward_referee_value']) if (k in b) {
    owner(k);
    const v = numIn(b[k]);
    if (!(v >= 0 && v <= MAX_EGP)) throw bad((k === 'reward_referral_value' ? 'قيمة مكافأة المُحيل' : 'قيمة مكافأة المُحال') + ': رقم بالجنيه من 0 لـ ' + MAX_EGP + ' — الخانة لا تُترك فارغة، والصفر معناها الناحية مقفولة.');
    D.setSetting(k, v); done.push(k);
  }
  if ('reward_cap_egp' in b) {
    owner('reward_cap_egp');
    const v = numIn(b.reward_cap_egp);
    if (!(v >= 0 && v <= MAX_EGP)) throw bad('سقف المكافأة الواحدة: رقم بالجنيه من 0 لـ ' + MAX_EGP + ' (صفر = مفيش سقف)');
    D.setSetting('reward_cap_egp', v); done.push('reward_cap_egp');
  }
  if ('reward_expiry_days' in b) {
    const v = Math.trunc(numIn(b.reward_expiry_days));
    if (!(v >= 0 && v <= MAX_DAYS)) throw bad('مدة صلاحية المكافأة: أيام من 0 لـ ' + MAX_DAYS + ' (صفر = بدون انتهاء)');
    D.setSetting('reward_expiry_days', v); done.push('reward_expiry_days');
  }
  if ('reward_payout_mode' in b) {
    const v = String(b.reward_payout_mode == null ? '' : b.reward_payout_mode).trim().toLowerCase();
    if (!MODES.includes(v)) throw bad('طريقة صرف المكافأة: credit (رصيد دائن على حساب الطرف) أو discount (خصم على أول فاتورة) — مفيش صرف كاش.');
    D.setSetting('reward_payout_mode', v); done.push('reward_payout_mode');
  }
  return done;
}

module.exports = { KEYS, NUM_KEYS, MODES, MAX_EGP, MAX_DAYS, missing, state, apply };
