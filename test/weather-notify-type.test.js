'use strict';
// ============================================================================
// WEATHER-NOTIFY-TYPE (2026-12-28) — نوع إشعار «weather» مستقل (UJ-NOTIF-11.5)
//
// شرط main: نوع مستقل بتفضيلات لوحده، ومتحوّلش تفضيلات الرحلات عشان ما يتقفلش معاها.
// الفحص سلوكي: بنشغّل weather.checkTrip بمزوّد مزيّف، ونقرا صف الإشعار اللي اتسجل.
//   node test/weather-notify-type.test.js
// ============================================================================
const H = require('./_evharness').boot('weather-notify');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
// النوع مش عمود في notifications — النوع بيحكم التفضيلات وقت التسجيل، والصف بيتسجل بالوسم tag
const rows = (uid) => D.db.prepare('SELECT * FROM notifications WHERE user_id=?').all(uid);

(async () => {
  const NT = require('../notify');
  const W = require('../weather');
  W.ensure();

  // النوع مسجل في قايمة التفضيلات اللي الشاشة بتعرضها
  ok(NT.EVENTS.some((e) => e.key === 'weather'), 'نوع weather في قايمة EVENTS (يظهر في تفضيلات الإشعارات)');
  ok(NT.EVENTS.filter((e) => e.key === 'weather').length === 1, 'مسجل مرة واحدة بس');

  const uTrip = H.user('wx_trip_off', 'operations', {});
  const uWx = H.user('wx_weather_off', 'operations', {});
  const uAll = H.user('wx_all_on', 'operations', {});
  NT.setPref(uTrip, 'trip', false);
  NT.setPref(uWx, 'weather', false);

  // ---- ١) النوع المستقل بيمشي لوحده ----
  NT.notify([uTrip], { title: 'تنبيه طقس', body: 'رياح 55 كم/س', type: 'weather', tag: 'w-1' });
  ok(rows(uTrip).length === 1, 'اللي قافل «الرحلات» لسه بيوصله «تحذير الطقس»', String(rows(uTrip).length));

  NT.notify([uTrip], { title: 'تحديث رحلة', body: 'حالة اتغيرت', type: 'trip', tag: 't-1' });
  ok(rows(uTrip).length === 1, 'وتفضيل «الرحلات» المقفول لسه مقفول (مفيش صف جديد)', String(rows(uTrip).length));

  // ---- ٢) اللي قافل الطقس مايوصلهوش ----
  NT.notify([uWx], { title: 'تنبيه طقس', body: 'رياح 55 كم/س', type: 'weather', tag: 'w-2' });
  ok(rows(uWx).length === 0, 'اللي قافل «تحذيرات الطقس» ماوصلوش', String(rows(uWx).length));
  NT.notify([uWx], { title: 'تحديث رحلة', body: 'حالة اتغيرت', type: 'trip', tag: 't-2' });
  ok(rows(uWx).length === 1, 'وعنده «الرحلات» لسه شغالة', String(rows(uWx).length));

  // ---- ٣) المحرّك نفسه بيبعت بالنوع الجديد ----
  const hourly = { time: ['2026-12-29T09:00', '2026-12-29T10:00'], temperature_2m: [30, 31], precipitation: [0, 6], wind_speed_10m: [55, 20] };
  const r = await W.checkTrip({ code: 'OP-WXN1', truck: 'TRK-X', from_lat: 30.0, from_lng: 31.2 }, {
    cfg: { enabled: true, wind_kmh: 40, rain_mm: 2, temp_high: 42, temp_low: 5, horizon_h: 12 },
    now: Date.parse('2026-12-29T08:00:00'), fetcher: async () => ({ ok: true, hourly }),
    participants: () => [{ id: uAll }]
  });
  ok(r && r.ok === true && r.warnings.length === 2, 'المحرّك لقى تحذيرين (رياح + أمطار)', JSON.stringify(r && r.warnings));
  const got = rows(uAll);
  ok(got.length === 2, 'الإشعارات اتسجلت بنوع weather (٢)', String(got.length));
  ok(got.every((x) => /^weather-OP-WXN1-/.test(String(x.tag || ''))), 'الوسم weather-<النقلة>-<المقياس>-<اليوم>', JSON.stringify(got.map((x) => x.tag)));
  ok(got.every((x) => /^weather-/.test(String(x.tag || ''))), 'ومفيش ولا إشعار منهم بوسم رحلة');

  // ---- ٤) تكرار نفس اليوم ما يبعتش تاني ----
  const r2 = await W.checkTrip({ code: 'OP-WXN1', truck: 'TRK-X', from_lat: 30.0, from_lng: 31.2 }, {
    cfg: { enabled: true, wind_kmh: 40, rain_mm: 2, temp_high: 42, temp_low: 5, horizon_h: 12 },
    now: Date.parse('2026-12-29T08:30:00'), fetcher: async () => ({ ok: true, hourly }),
    participants: () => [{ id: uAll }]
  });
  ok(rows(uAll).length === 2, 'نفس النقلة ونفس المقياس ونفس اليوم = مفيش تكرار', String(rows(uAll).length));
  ok(r2 && r2.sent === 0, 'الرد بيقول مفيش إرسال جديد', String(r2 && r2.sent));

  console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
  H.done(null, { pass: checks, fail: fails });   // UJ-NOTIF-11.5: الفحوص معدودة في الملف — لازم تتقال للهارنس بدل «٠ فحوص»
  process.exit(fails ? 1 : 0);
})();
