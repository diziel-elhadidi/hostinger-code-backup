'use strict';
// lastseen.js — TRIP-LAST-SEEN-AGE (٢٥ ديسمبر ٢٠٢٦): كارت النقلة محتاج «الموقع متوقف من X دقيقة».
// كان /api/operations بيرجّع النقلة من غير عمر آخر موقع، فالكارت مايعرفش يقول الموقع قديم ولا لسه حي.
// المصدر الواحد: truck_positions (آخر نبضة لكل عربية، radar.js) — مفيش جدول تاني للموقع الحالي.
const D = require('./db');
const STALE_MIN = 15;   // أكتر من كده = الموقع متوقف (نفس حدود الرادار اللي بيبعت كل ٥ دقايق)

function ageOf(truck, nowMs) {
  if (!truck) return { last_seen_at: null, last_seen_age_min: null, last_seen_stale: null, last_seen_source: null };
  let r = null;
  try { r = D.db.prepare('SELECT ts, source FROM truck_positions WHERE truck=?').get(String(truck)); } catch (e) { r = null; }
  const ts = r && Number(r.ts) ? Number(r.ts) : 0;
  if (!ts) return { last_seen_at: null, last_seen_age_min: null, last_seen_stale: true, last_seen_source: null };   // مفيش نبضة خالص = مش حي
  const now = Number.isFinite(+nowMs) ? +nowMs : Date.now();
  const age = Math.max(0, Math.round((now - ts) / 60000));
  return { last_seen_at: new Date(ts).toISOString(), last_seen_age_min: age, last_seen_stale: age >= STALE_MIN, last_seen_source: r.source || null };
}

// بتضيف العمر على صف النقلة — بتتنادى من visibleRow في server.js (نقطة واحدة للقايمة والكارت)
function decorate(row) {
  if (!row || !row.truck) return row;
  return Object.assign({}, row, ageOf(row.truck));
}

module.exports = { ageOf, decorate, STALE_MIN };
