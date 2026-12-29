'use strict';
// test/ETA-DELAY-PREDICTION.test.js — بند ETA-DELAY-PREDICTION (٣٠ ديسمبر ٢٠٢٦)
//   التوقع من آخر نقطة GPS + الميعاد، وسبب واضح لما الدليل ناقص. من غير قاعدة بيانات ومن غير شبكة.
//   node test/ETA-DELAY-PREDICTION.test.js
const E = require('../eta');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const eq = (a, b, name) => ok(a === b, name, a);
const near = (a, b, tol) => Math.abs(Number(a) - Number(b)) <= (tol == null ? 0.11 : tol);

const NOW = Date.parse('2026-12-30T12:00:00Z');
const CAIRO = { lat: 30.0444, lng: 31.2357 };
const ASWAN = { lat: 24.0889, lng: 32.8998 };
const pt = (lat, lng, minutesAgo) => ({ lat, lng, ts: NOW - minutesAgo * 60000 });

// ١) مفيش نقطة خالص → سبب واضح، مفيش رقم مخترع
{
  const r = E.core({ last: null, dest: ASWAN, points: [], promised_at: '2026-12-30', now: NOW });
  eq(r.status, 'unknown', '١) مفيش نقطة: status = unknown');
  eq(r.reason, 'no_gps', '٢) السبب مكتوب no_gps');
  eq(r.minutes, null, '٣) مفيش minutes مخترع');
  eq(r.confidence, 'none', '٤) confidence = none');
}
// ٢) مفيش وجهة → no_dest
{
  const r = E.core({ last: pt(28, 31, 5), dest: null, points: [], promised_at: null, now: NOW });
  eq(r.reason, 'no_dest', '٥) مفيش وجهة: reason = no_dest');
  eq(r.status, 'unknown', '٦) ومفيش توقع');
}
// ٣) نقطة قديمة (٩٠ دقيقة) → stale، المسافة الحقيقية بتفضل والتوقع ممنوع
{
  const r = E.core({ last: pt(28, 31, 90), dest: ASWAN, points: [pt(28, 31, 95), pt(28.1, 31, 90)], promised_at: '2026-12-30', now: NOW });
  eq(r.status, 'stale', '٧) نقطة أقدم من ٦٠ دقيقة: status = stale');
  eq(r.reason, 'stale_gps', '٨) والسبب stale_gps');
  eq(r.minutes, null, '٩) مفيش وقت وصول من نقطة قديمة');
  ok(r.remaining_km > 0, '١٠) المسافة الباقية بتتحسب (دليل حقيقي)', r.remaining_km);
}
// ٤) نقطة طرية من غير عينات سرعة → ٥٠ كم/س الافتراضية وconfidence low
{
  const r = E.core({ last: pt(28, 31, 2), dest: ASWAN, points: [], promised_at: '2026-12-30', now: NOW });
  eq(r.status, 'ok', '١١) نقطة طرية: status = ok');
  eq(r.speed_kmh, 50, '١٢) من غير عينات: السرعة ٥٠ الافتراضية');
  eq(r.confidence, 'low', '١٣) عينات أقل من ٣: confidence low');
  ok(r.minutes >= 1, '١٤) minutes على الأقل ١', r.minutes);
}
// ٥) معامل الطريق: المسافة الباقية = haversine × ١٫٢٥
{
  const km = E.haversineKm({ lat: 28, lng: 31 }, ASWAN);
  const r = E.core({ last: pt(28, 31, 2), dest: ASWAN, points: [], promised_at: null, now: NOW });
  ok(near(r.remaining_km, km * 1.25, 0.2), '١٥) المسافة الباقية = haversine × معامل الطريق ١٫٢٥', { got: r.remaining_km, want: Math.round(km * 1.25 * 10) / 10 });
}
// ٦) سرعة من العينات + تقييد ٢٠–٩٠ + confidence high مع ٣ عينات
{
  const pts = [{ lat: 29.0, lng: 31.0, ts: NOW - 40 * 60000 }, { lat: 28.5, lng: 31.5, ts: NOW - 20 * 60000 }, { lat: 28.0, lng: 31.0, ts: NOW - 2 * 60000 }];
  const r = E.core({ last: pts[2], dest: ASWAN, points: pts, promised_at: '2026-12-30', now: NOW });
  eq(r.samples, 3, '١٦) عدد العينات ٣');
  eq(r.confidence, 'high', '١٧) ٣ عينات: confidence high');
  ok(r.speed_kmh >= 20 && r.speed_kmh <= 90, '١٨) السرعة مقيدة بين ٢٠ و٩٠', r.speed_kmh);
  const fast = E.core({ last: pt(28, 31, 1), dest: ASWAN, points: [{ lat: 20, lng: 31, ts: NOW - 30 * 60000 }, { lat: 28, lng: 31, ts: NOW - 1 * 60000 }], promised_at: null, now: NOW });
  eq(fast.speed_kmh, 90, '١٩) سرعة مستحيلة بتتقص لـ٩٠');
  const slow = E.core({ last: pt(28, 31, 1), dest: ASWAN, points: [{ lat: 28.001, lng: 31, ts: NOW - 30 * 60000 }, { lat: 28, lng: 31, ts: NOW - 1 * 60000 }], promised_at: null, now: NOW });
  eq(slow.speed_kmh, 20, '٢٠) سرعة صفرية بتترفع لـ٢٠');
}
// ٧) التأخير: موجب = متأخر · سالب = بدري
{
  const late = E.core({ last: pt(28, 31, 2), dest: ASWAN, points: [], promised_at: '2026-12-30T00:00:00Z', now: NOW });
  ok(late.delay_minutes > 0, '٢١) ميعاد فات: تأخير موجب', late.delay_minutes);
  const early = E.core({ last: pt(28, 31, 2), dest: ASWAN, points: [], promised_at: '2026-12-31T00:00:00Z', now: NOW });
  ok(early.delay_minutes < 0, '٢٢) ميعاد بعيد: بدري (سالب)', early.delay_minutes);
  eq(late.at, new Date(NOW + late.minutes * 60000).toISOString(), '٢٣) at = دلوقتي + minutes');
}
// ٨) الميعاد بتاريخ بس = ٢٣:٥٩
{
  eq(E.promisedIso('2026-12-30'), new Date(Date.parse('2026-12-30T23:59:00')).toISOString(), '٢٤) تاريخ بس = آخر اليوم ٢٣:٥٩');
  eq(E.promisedIso(''), null, '٢٥) مفيش ميعاد = null');
}
// ٩) الإعدادات: بتتقري من settings وبتحكم النتيجة
{
  const r = E.core({ last: pt(28, 31, 2), dest: ASWAN, points: [], promised_at: null, now: NOW, cfg: E.cfgOf({ eta_road_factor: 2, eta_default_speed: 80, eta_stale_min: 5 }) });
  const km = E.haversineKm({ lat: 28, lng: 31 }, ASWAN);
  ok(near(r.remaining_km, km * 2, 0.2), '٢٦) eta_road_factor من الإعدادات (٢)', r.remaining_km);
  eq(r.speed_kmh, 80, '٢٧) eta_default_speed من الإعدادات (٨٠)');
  const old = E.core({ last: pt(28, 31, 10), dest: ASWAN, points: [], promised_at: null, now: NOW, cfg: E.cfgOf({ eta_stale_min: 5 }) });
  eq(old.status, 'stale', '٢٨) eta_stale_min من الإعدادات (١٠ دقايق = قديمة)');
}
// ١٠) haversine معروف: القاهرة ← الإسكندرية ~ ١٨٠ كم
{
  const km = E.haversineKm(CAIRO, { lat: 31.2001, lng: 29.9187 });
  ok(km > 160 && km < 200, '٢٩) القاهرة ← الإسكندرية بين ١٦٠ و٢٠٠ كم', km);
  eq(E.haversineKm(null, CAIRO), null, '٣٠) إحداثيات ناقصة = null مش صفر');
}


// ١١) الربط في track.js: الأسماء القديمة بالحرف + الجديد، والرابط العام بأربع حقول بس
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'track.js'), 'utf8');
  ok(/remaining_km: _km, eta_minutes: _etaMin, eta_at: _etaAt, due_at: _dueAt, eta: _eta/.test(src), '٣١) شاشة الموظف: المفاتيح القديمة بالحرف + eta', 'track.js');
  const pub = (src.match(/_pubTrip\.eta = \{[^}]*\}/) || [''])[0];
  ok(/at: _e\.at/.test(pub) && /minutes: _e\.minutes/.test(pub) && /remaining_km: _e\.remaining_km/.test(pub) && /confidence: _e\.confidence/.test(pub), '٣٢) الرابط العام بيرجّع eta بأربع حقول', pub);
  ok(!/price|ins_|insur|commission|margin|driver_phone|phone/.test(pub), '٣٣) صفر حقل محظور في الرابط العام', pub);
  ok(/require\('\.\/eta'\)\.etaOf/.test(src), '٣٤) الحساب جاي من eta.js مش مكرر في track.js', 'track.js');
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
