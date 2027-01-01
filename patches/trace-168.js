'use strict';
// بند 168: تتبع منطقي مستقل عن db.js — بيحاكي المسارين اللي اتعدّلوا:
// 1) portal.js: /requests/:code/confirm-price — رفض لو السعر المبعوت مش مطابق للسعر المرسل بالظبط.
// 2) offers-accept.js: accept — رفض لو price_confirm_enforce=true ومفيش price_confirmed_at.

function assert(cond, msg) { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else { console.log('OK:', msg); } }

// --- محاكاة confirm-price (portal.js) ---
function confirmPrice(cur, body) {
  if (!['مرسل للعميل', 'تفاوض'].includes(String(cur.status || '').trim())) return { ok: false, reason: 'status' };
  const sentPrice = Number(cur.price); if (!(sentPrice > 0)) return { ok: false, reason: 'no_price' };
  const given = Number(body.price);
  if (!Number.isFinite(given) || Math.round(given * 100) !== Math.round(sentPrice * 100)) return { ok: false, reason: 'mismatch' };
  return { ok: true, price_confirmed_at: 'NOW', price_confirmed_by: 'عميل تجريبي' };
}

assert(confirmPrice({ status: 'مرسل للعميل', price: 15000 }, { price: 15000 }).ok === true, 'تأكيد سعر مطابق بالظبط — يعدّي');
assert(confirmPrice({ status: 'مرسل للعميل', price: 15000 }, { price: 15000.004 }).ok === true, 'فروق تقريب تافهة (≤ قرش) — يعدّي');
assert(confirmPrice({ status: 'مرسل للعميل', price: 15000 }, { price: 14000 }).ok === false, 'سعر مختلف — يترفض');
assert(confirmPrice({ status: 'جديد', price: 15000 }, { price: 15000 }).ok === false, 'الطلب لسه ما اتسعّرش — يترفض');
assert(confirmPrice({ status: 'تم الاتفاق', price: 15000 }, { price: 15000 }).ok === false, 'الطلب خرج من مرحلة التسعير خلاص — يترفض');
assert(confirmPrice({ status: 'مرسل للعميل', price: 0 }, { price: 0 }).ok === false, 'مفيش سعر مرسل أصلًا — يترفض');

// --- محاكاة حارس القبول (offers-accept.js) ---
function acceptGate(enforceOn, row) {
  if (enforceOn === true) { if (!row.price_confirmed_at) return { ok: false, reason: 'price_not_confirmed' }; }
  return { ok: true };
}

assert(acceptGate(false, { price_confirmed_at: null }).ok === true, 'الإعداد مطفي (الافتراضي) — القبول الداخلي يكمّل عادي من غير تعطيل');
assert(acceptGate(true, { price_confirmed_at: null }).ok === false, 'الإعداد مفعّل ومفيش تأكيد عميل — يترفض');
assert(acceptGate(true, { price_confirmed_at: '2026-12-17T10:00:00Z' }).ok === true, 'الإعداد مفعّل والعميل أكّد كتابةً — يعدّي');

if (process.exitCode) { console.error('TRACE FAILED'); } else { console.log('TRACE OK — كل الحالات طابقت المتوقع'); }
