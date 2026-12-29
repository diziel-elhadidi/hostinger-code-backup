'use strict';
// eta.js — ETA-DELAY-PREDICTION (بند ETA-DELAY-PREDICTION · ٣٠ ديسمبر ٢٠٢٦)
// منطق خالص: مفيش قاعدة بيانات، مفيش شبكة، مفيش وقت بيتقرا من برّه — كل حاجة بتتمرر.
// الهدف: توقع وقت الوصول والتأخير من آخر نقطة GPS + الميعاد المتفق عليه، ولما الدليل ناقص
// بنرجّع سبب واضح بدل رقم مخترع.

const DEFAULTS = {
  road_factor: 1.25,   // معامل الطريق: المسافة على الخريطة مش المسافة الماشية
  default_speed: 50,   // كم/س لما مفيش عينات سرعة
  stale_min: 60,       // نقطة أقدم من كده = قديمة (مفيش توقع)
  sample_min: 45,      // نافذة حساب السرعة
  min_speed: 20,
  max_speed: 90,
  min_samples: 3
};

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r1 = (n) => Math.round(Number(n) * 10) / 10;

// مسافة دائرية عظمى بالكيلومتر — منزلة عشرية واحدة
function haversineKm(a, b) {
  if (!a || !b) return null;
  const lat1 = Number(a.lat), lng1 = Number(a.lng), lat2 = Number(b.lat), lng2 = Number(b.lng);
  if (![lat1, lng1, lat2, lng2].every((x) => Number.isFinite(x))) return null;
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return r1(2 * R * Math.asin(Math.sqrt(h)));
}

// إعدادات: eta_road_factor · eta_default_speed · eta_stale_min من settings، والباقي افتراضيات
function cfgOf(settings) {
  const s = settings || {};
  return {
    road_factor: num(s.eta_road_factor, DEFAULTS.road_factor),
    default_speed: num(s.eta_default_speed, DEFAULTS.default_speed),
    stale_min: num(s.eta_stale_min, DEFAULTS.stale_min),
    sample_min: DEFAULTS.sample_min,
    min_speed: DEFAULTS.min_speed,
    max_speed: DEFAULTS.max_speed,
    min_samples: DEFAULTS.min_samples
  };
}

// الميعاد: تاريخ بس = آخر لحظة في اليوم (٢٣:٥٩) زي شاشة التتبع القديمة بالحرف
function promisedIso(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s + 'T23:59:00') : Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function core({ last, dest, points, promised_at, now, cfg }) {
  const c = Object.assign({}, DEFAULTS, cfg || {});
  const t = num(now, null);
  const promised = promisedIso(promised_at);
  const base = {
    status: 'unknown', reason: 'no_gps', remaining_km: null, speed_kmh: null, minutes: null,
    at: null, promised_at: promised, delay_minutes: null, confidence: 'none', samples: 0
  };
  if (!last || !Number.isFinite(Number(last.lat)) || !Number.isFinite(Number(last.lng))) return Object.assign(base, { reason: 'no_gps' });
  if (!dest || !Number.isFinite(Number(dest.lat)) || !Number.isFinite(Number(dest.lng))) return Object.assign(base, { reason: 'no_dest' });

  const km = haversineKm(last, dest);
  if (km == null) return Object.assign(base, { reason: 'no_gps' });
  const remaining = r1(km * c.road_factor);

  // نقطة قديمة: المسافة الحقيقية بتفضل، بس مفيش توقع وقت
  const lastTs = num(last.ts, null);
  const ageMin = lastTs == null ? null : (t - lastTs) / 60000;
  if (ageMin != null && ageMin > c.stale_min) {
    return Object.assign(base, { status: 'stale', reason: 'stale_gps', remaining_km: remaining, samples: 0 });
  }

  // السرعة: من عينات آخر sample_min دقيقة (إزاحة أول نقطة لآخر نقطة في النافذة)
  const win = (Array.isArray(points) ? points : [])
    .filter((p) => p && Number.isFinite(Number(p.ts)) && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)) && (t - Number(p.ts)) / 60000 <= c.sample_min)
    .sort((a, b) => Number(a.ts) - Number(b.ts));
  const samples = win.length;
  let speed = null;
  if (samples >= 2) {
    const a = win[0], b = win[win.length - 1];
    const dkm = haversineKm(a, b), dh = (Number(b.ts) - Number(a.ts)) / 3600000;
    if (dkm != null && dh > 0) speed = dkm / dh;
  }
  if (speed == null || !Number.isFinite(speed)) speed = c.default_speed;
  speed = r1(Math.min(c.max_speed, Math.max(c.min_speed, speed)));

  const minutes = Math.max(1, Math.round((remaining / speed) * 60));
  const at = t == null ? null : new Date(t + minutes * 60000).toISOString();
  const delay = at && promised ? Math.round((Date.parse(at) - Date.parse(promised)) / 60000) : null;
  return {
    status: 'ok', reason: null, remaining_km: remaining, speed_kmh: speed, minutes, at,
    promised_at: promised, delay_minutes: delay,
    confidence: samples >= c.min_samples ? 'high' : 'low',
    samples
  };
}

// etaOf(o, settings) — o فيه last · dest · points · promised_at · now
function etaOf(o, settings) {
  const x = o || {};
  return core({ last: x.last, dest: x.dest, points: x.points, promised_at: x.promised_at != null ? x.promised_at : x.delivery_date, now: x.now, cfg: cfgOf(settings) });
}

module.exports = { DEFAULTS, core, etaOf, cfgOf, haversineKm, promisedIso };
