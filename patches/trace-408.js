'use strict';
// بند 408: تتبع منطقي مستقل عن db.js — يحاكي:
// 1) portal.js: /requests/:code/confirm-data — العميل يأكّد بيانات طلبه قبل التسعير.
// 2) server.js: أول سعر مبعوت — يترفض لو data_confirm_enforce=true ومفيش data_confirmed_at.

function assert(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else { console.log('OK:', msg); } }

function isPriced(f) { return Number(f.price || 0) > 0 || String(f.status || '').trim() === 'تم الاتفاق'; }

function confirmData(cur) {
  if (!['جديد', 'ناقص بيانات', 'قيد التسعير'].includes(String(cur.status || '').trim()) || isPriced(cur)) return { ok: false };
  return { ok: true, data_confirmed_at: 'NOW' };
}

assert(confirmData({ status: 'جديد' }).ok === true, 'طلب جديد لسه ما اتسعّرش — يعدّي');
assert(confirmData({ status: 'قيد التسعير' }).ok === true, 'طلب قيد التسعير بس لسه مالوش سعر — يعدّي');
assert(confirmData({ status: 'مرسل للعميل', price: 15000 }).ok === false, 'الطلب اتسعّر خلاص — يترفض');
assert(confirmData({ status: 'تم الاتفاق', price: 15000 }).ok === false, 'الطلب خرج من مرحلة التسعير — يترفض');

function firstPriceGate(enforceOn, existing) {
  const priceChanged = !(Number(existing.price || 0) > 0) ? true : false; // محاكاة أول سعر (existing.price فاضي)
  if (!priceChanged) return { ok: true };
  if (enforceOn === true && !existing.data_confirmed_at) return { ok: false, reason: 'data_not_confirmed' };
  return { ok: true };
}

assert(firstPriceGate(false, { price: null, data_confirmed_at: null }).ok === true, 'الإعداد مطفي (الافتراضي) — السعر الأول يتبعت عادي');
assert(firstPriceGate(true, { price: null, data_confirmed_at: null }).ok === false, 'الإعداد مفعّل ومفيش تأكيد بيانات — يترفض');
assert(firstPriceGate(true, { price: null, data_confirmed_at: '2026-12-17T10:00:00Z' }).ok === true, 'الإعداد مفعّل والعميل أكّد البيانات — يعدّي');
assert(firstPriceGate(true, { price: 15000, data_confirmed_at: null }).ok === true, 'سعر موجود بالفعل (مش أول سعر) — الحارس ما بيتفعّلش تاني');

if (process.exitCode) { console.error('TRACE FAILED'); } else { console.log('TRACE OK — كل الحالات طابقت المتوقع'); }
