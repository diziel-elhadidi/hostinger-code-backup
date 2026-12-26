'use strict';
// paygateauth.js — مين يقدر يغيّر وضع بوابة فلوس (٢٥ ديسمبر ٢٠٢٦ — قرار main/محمد).
// القاعدة:
//   • القايمة المصرّح لها في الإعداد pay_gate_mode_authorized (IDs) — والـseed الافتراضي [3, 159] (elhadidi · melhadidi).
//   • أي حد تاني ⇒ 403.
//   • كل تغيير يتسجل: الاسم · السبب · الوقت · القديم والجديد.
//   • مفيش إعداد للبوابة نفسها ⇒ منع (fail-closed)، مش warn.
const D = () => require('./db');   // lazy: الموديول بيتحمّل من مسارات مختلفة (منها payoutgate) — مفيش فتح قاعدة وقت التحميل

const SEED = [3, 159];                 // seed صف النشر — محمد (elhadidi 3) و(melhadidi 159). 4 (melhadidi93@gmail.com) مستبعد ومتعطّل.
const KEY = 'pay_gate_mode_authorized';
const MODES = ['block', 'warn', 'off'];

function allowedIdsFrom(settings) {
  let raw = null;
  try { raw = (settings || {})[KEY]; } catch (e) { raw = null; }
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string' && raw.trim()) { try { const j = JSON.parse(raw); if (Array.isArray(j)) list = j; } catch (e) { list = raw.split(',').map((x) => x.trim()); } }
  const nums = list.map((x) => Number(x)).filter((x) => Number.isFinite(x) && x > 0);
  return nums.length ? nums : SEED.slice();   // قايمة فاضية ⇒ الـseed (مش «الكل»)
}

function allowedIds() {
  let s = {};
  try { s = D().getSettings() || {}; } catch (e) { s = {}; }
  return allowedIdsFrom(s);
}

// ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): نفس القرار على إعدادات جاهزة — عشان المسارات اللي بتقرا من قاعدة محقونة.
function canChangeFor(user, settings) {
  const id = Number(user && user.id);
  if (!Number.isFinite(id)) return false;
  return allowedIdsFrom(settings).includes(id);
}

function canChange(user) {
  let s = {};
  try { s = D().getSettings() || {}; } catch (e) { s = {}; }
  return canChangeFor(user, s);
}

function modeOf(gateKey) {
  try {
    const s = D().getSettings() || {};
    const v = String(s[gateKey] == null ? '' : s[gateKey]).trim().toLowerCase();
    if (MODES.includes(v)) return v;
  } catch (e) {}
  return 'block';                     // مفيش إعداد ⇒ منع
}

function setMode(user, gateKey, value, reason) {
  const who = (user && (user.username || user.name)) || 'system';
  if (!canChange(user)) { const e = new Error('تغيير وضع بوابة الفلوس لمحمد أو المصرّح له بس'); e.status = 403; e.code = 'PAYGATE_MODE_FORBIDDEN'; throw e; }
  const v = String(value || '').trim().toLowerCase();
  if (!MODES.includes(v)) { const e = new Error('الوضع لازم يكون block أو warn أو off'); e.status = 400; e.code = 'PAYGATE_MODE_BAD'; throw e; }
  const why = String(reason || '').trim();
  if (why.length < 5) { const e = new Error('اكتب سبب التغيير (٥ حروف على الأقل)'); e.status = 400; e.code = 'PAYGATE_MODE_REASON'; throw e; }
  const before = modeOf(gateKey);
  try { D().setSetting(gateKey, v); } catch (e) { const e2 = new Error('تعذر حفظ الوضع'); e2.status = 500; throw e2; }
  try { D().audit(who, 'pay_gate_mode_changed', 'settings', gateKey, { gate: gateKey, from: before, to: v, reason: why, at: new Date().toISOString(), user_id: Number(user && user.id) || null }); } catch (e) {}
  return { ok: true, gate: gateKey, from: before, to: v, reason: why };
}

module.exports = { SEED, KEY, MODES, allowedIds, allowedIdsFrom, canChange, canChangeFor, modeOf, setMode };
