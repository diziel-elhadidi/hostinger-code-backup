'use strict';
// creditpolicy.js — CREDIT-LIMIT-NOT-ON-PORTAL-PATH
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282564908 عبر main): «الائتمان مقفول من عندي — أنا بس اللي أفتحه».
// الخمس قواعد اللي بينفّذها الملف ده:
//   ١) الحد الافتراضي صفر لكل عميل جديد            ⇒ defaultLimit() + db.insert (parties)
//   ٢) مفيش دور تاني يفتح/يزوّد حد                  ⇒ canSetLimit() (admin بس = حساب محمد)
//   ٣) الحد بيتحسب على كل مسارات الطلب              ⇒ applyZeroLimitDeposit() على db.insert('offers')
//      (نقطة واحدة كل المسارات بتعدي منها) + createguard على المسارات نفسها
//   ٤) التجاوز يتوقف ويطلب موافقة محمد بالاسم        ⇒ createguard (admin بس + سطر تدقيق credit_approval_needed)
//   ٥) حد صفر ⇒ الطلب يتحول عربون، مش يترفض        ⇒ applyZeroLimitDeposit()
const D = require('./db');
const PT = require('./payterms');

const CLIENT_TYPES = ['عميل مباشر', 'عميل باطن'];

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }

function limitOf(code) {
  try {
    const r = D.db.prepare('SELECT credit_limit, credit_days, type FROM parties WHERE code=?').get(String(code || ''));
    if (!r) return { found: false, limit: 0, unset: true, days: 0 };
    const raw = r.credit_limit;
    const unset = raw == null || String(raw).trim() === '';
    return { found: true, limit: Number(raw) || 0, unset, days: Number(r.credit_days) || 0 };
  } catch (e) { return { found: false, limit: 0, unset: true, days: 0 }; }
}

function isClientType(t) { return CLIENT_TYPES.includes(String(t || '').trim()); }

// ١) الحد الافتراضي: صفر — مفيش آجل لحد ما محمد يفتحه
function defaultLimit() { return 0; }

// ٢) مين يفتح/يزوّد الحد: حساب محمد (admin) بس — مبيعات/تنفيذي/محاسب/تشغيل ممنوعين بالاسم
function canSetLimit(u) { return !!u && String(u.role || '') === 'admin'; }
function denySetLimitMessage(field) {
  return (field === 'credit_days' ? 'أيام السماح للسداد' : 'حد الائتمان') + ' يفتحه محمد (حساب مدير النظام) بنفسه — مفيش دور تاني يزوّده.';
}

function depositPct() { const v = Math.trunc(Number(settings().pay_sched_deposit)); return (v > 0 && v <= 99) ? v : 10; }

function needsDeposit(code) { return limitOf(code).limit <= 0; }

// ٥) حد صفر + طلب محسوب آجل ⇒ عربون (advance) بدل رفض. بيرجّع {applied} وبيعدّل الصف نفسه.
function applyZeroLimitDeposit(obj) {
  if (!obj || typeof obj !== 'object') return { applied: false };
  const client = String(obj.client || '').trim();
  if (!client) return { applied: false };
  if (PT.codeOf(obj.pay_terms) !== 'credit') return { applied: false };
  const l = limitOf(client);
  if (l.limit > 0) return { applied: false };
  obj.pay_terms = 'advance';
  if (!(Number(obj.advance_pct) > 0)) obj.advance_pct = depositPct();
  if (String(obj.pay_method || '') === 'credit') obj.pay_method = 'cash';
  obj.credit_days = 0;
  const tag = '[حد ائتمان صفر: الطلب اتحوّل لعربون ' + obj.advance_pct + '٪]';
  if (String(obj.notes || '').indexOf(tag) === -1) obj.notes = ((String(obj.notes || '').trim() + ' · ' + tag).replace(/^ · /, '')).slice(0, 500);
  return { applied: true, client, limit: l.limit, advance_pct: obj.advance_pct, unset: l.unset };
}

module.exports = { CLIENT_TYPES, isClientType, limitOf, defaultLimit, canSetLimit, denySetLimitMessage, depositPct, needsDeposit, applyZeroLimitDeposit };
