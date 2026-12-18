'use strict';

const TZ = 'Africa/Cairo';
const DAY = 86400000;
const wallDateTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function asUTCWallTime(ms) {
  const p = Object.fromEntries(wallDateTime.formatToParts(new Date(ms)).filter(x => x.type !== 'literal').map(x => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}
function localMidnight(utcWallTime) {
  let guess = utcWallTime;
  for (let n = 0; n < 4; n++) {
    const delta = utcWallTime - asUTCWallTime(guess);
    if (!delta) return guess;
    guess += delta;
  }
  /* في ساعة مش موجودة بسبب التوقيت الصيفي، أول لحظة بعد القفزة هي بداية اليوم. */
  const choices = [guess, guess - DAY / 24, guess + DAY / 24];
  const valid = choices.filter(ms => asUTCWallTime(ms) >= utcWallTime);
  if (!valid.length) throw new Error('تعذر تحديد نهاية حجز الائتمان');
  return Math.min(...valid);
}
function daysOf(settings, key, fallback) {
  const raw = settings && settings[key];
  if (raw == null || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('إعداد مدة حجز الائتمان غير صحيح');
  return n;
}
function expiresAt(pickup, createdAt, settings) {
  if (!pickup) {
    const created = Date.parse(createdAt);
    if (!Number.isFinite(created)) throw new Error('تاريخ إنشاء حجز الائتمان غير صحيح');
    return new Date(created + daysOf(settings, 'credit_hold_days_default', 14) * DAY).toISOString();
  }
  const date = new Date(pickup + 'T00:00:00.000Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== pickup) throw new Error('تاريخ التحميل غير صحيح');
  const nextDay = +date + (1 + daysOf(settings, 'credit_hold_days_after_pickup', 3)) * DAY;
  return new Date(localMidnight(nextDay)).toISOString();
}
module.exports = { expiresAt };
