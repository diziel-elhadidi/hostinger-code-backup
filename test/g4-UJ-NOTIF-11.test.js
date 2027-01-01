'use strict';
// test/g4-UJ-NOTIF-11.test.js — UJ-NOTIF-11 / 11.3 / 11.5: تنبيه طقس على النقلات.
// قرار محمد (282187827، ٢٨ ديسمبر ٢٠٢٦): Open-Meteo مجاني بلا مفتاح · المقاييس حرارة/أمطار/رياح ·
// المستلمين أطراف النقلة · إشعار فقط (مفيش مكالمة ولا SMS) · العتبات من الإعدادات · فشل المزوّد مايكسرش النقلة.
const { src, ok, done, tempDb } = require('./_g4');
const W_SRC = src('weather.js');
const S_SRC = src('server.js');
const APP = src('public/app.js');
const { D } = tempDb('uj-notif-11');
const W = require('../weather');

// ١) المزوّد: Open-Meteo، بلا مفتاح
ok(/api\.open-meteo\.com\/v1\/forecast/.test(W_SRC), 'UJ-NOTIF-11 · المزوّد Open-Meteo (المسار الرسمي)');
ok(!/api[_-]?key|apikey|appid|APP_ID|secret/i.test(W_SRC), 'UJ-NOTIF-11 · مفيش مفتاح API في الكود');
ok(/timezone=Africa%2FCairo/.test(W_SRC), 'UJ-NOTIF-11 · التوقيت بتاع مصر');
ok(/temperature_2m/.test(W_SRC) && /precipitation/.test(W_SRC) && /wind_speed_10m/.test(W_SRC), 'UJ-NOTIF-11 · المقاييس التلاتة بس: حرارة · أمطار · رياح');
ok(!/humidity|pressure|uv_index|visibility|cloud/.test(W_SRC), 'UJ-NOTIF-11 · مفيش مقياس زيادة عن التلاتة');

// ٢) العتبات الافتراضية + من الإعدادات (كل واحدة لوحدها)
const d0 = W.cfg();
ok(d0.wind_kmh === 40 && d0.rain_mm === 2 && d0.temp_high === 42 && d0.temp_low === 5, 'UJ-NOTIF-11 · الافتراضي ٤٠ كم/س · ٢ مم · ٤٢° · ٥°', d0);
D.setSetting('weather_alerts', { wind_kmh: 25, rain_mm: 0.5, temp_high: 38, temp_low: 10 });
const d1 = W.cfg();
ok(d1.wind_kmh === 25 && d1.rain_mm === 0.5 && d1.temp_high === 38 && d1.temp_low === 10, 'UJ-NOTIF-11 · العتبات بتتقرا من الإعدادات', d1);
ok(/weather_alerts/.test(S_SRC) && /settings_weather_alerts/.test(S_SRC), 'UJ-NOTIF-11 · الإعدادات بتتحفظ من السيرفر (settings PUT)');
ok(/function weatherCard/.test(APP) && /main\.appendChild\(weatherCard\(s\)\)/.test(APP), 'UJ-NOTIF-11 · العتبات بتتغيّر من شاشة الإعدادات');
ok(/wind_kmh/.test(APP) && /rain_mm/.test(APP) && /temp_high/.test(APP) && /temp_low/.test(APP), 'UJ-NOTIF-11 · الأربعة في الشاشة كل واحد لوحده');

// ٣) التقييم: بيعدّي العتبة ولا بيعدّيهاش
const now = Date.parse('2026-12-28T04:00:00+02:00');
const mk = (temps, rains, winds) => ({ time: ['2026-12-28T04:00', '2026-12-28T05:00', '2026-12-28T06:00'], temperature_2m: temps, precipitation: rains, wind_speed_10m: winds });
const c = { enabled: true, wind_kmh: 40, rain_mm: 2, temp_high: 42, temp_low: 5, horizon_h: 12 };
const w1 = W.evaluate(mk([30, 44, 31], [0, 0, 0], [10, 55, 12]), c, now);
ok(w1.some((x) => x.metric === 'wind') && w1.some((x) => x.metric === 'temp_high'), 'UJ-NOTIF-11 · رياح ٥٥ وحرارة ٤٤ بيطلّعوا تنبيه', w1);
ok(!w1.some((x) => x.metric === 'rain'), 'UJ-NOTIF-11 · مفيش أمطار ⇒ مفيش تنبيه أمطار');
ok(W.evaluate(mk([30, 31, 32], [0, 3, 0], [10, 12, 11]), c, now).some((x) => x.metric === 'rain'), 'UJ-NOTIF-11 · أمطار ٣ مم بتطلّع تنبيه');
ok(W.evaluate(mk([30, 3, 32], [0, 0, 0], [10, 12, 11]), c, now).some((x) => x.metric === 'temp_low'), 'UJ-NOTIF-11 · حرارة ٣° بتطلّع تنبيه برودة');
ok(W.evaluate(mk([30, 31, 32], [0, 0, 0], [10, 12, 11]), c, now).length === 0, 'UJ-NOTIF-11 · جو عادي ⇒ صفر تنبيه');

// ٤) المستلمين: أطراف النقلة (مش قايمة ثابتة) + إشعار مش مكالمة
ok(/require\('\.\/chat'\)\.participants|o2\.participants/.test(W_SRC), 'UJ-NOTIF-11 · المستلمين من أطراف النقلة (chat.participants)');
const W_CODE = W_SRC.replace(/^\s*\/\/.*$/gm, '');   // الكود من غير تعليقات — التعليق بيقول «مفيش SMS» فمش دليل
ok(!/trip_calls|kind:\s*'call'|placeCall|sip\.|twilio|\bsms\b/i.test(W_CODE), 'UJ-NOTIF-11 · مفيش مكالمة صوتية ولا SMS في الموديول');
(async () => {
  const seen = [];
  const op = { code: 'OP-T1', to_lat: 30.05, to_lng: 31.25, truck: 'T-1', client: 'C-1', driver: 'DR-1' };
  const ids = [{ id: 11, role: 'client' }, { id: 12, role: 'driver' }, { id: 13, role: 'ops' }, { id: 14, role: 'agent' }];
  const r1 = await W.checkTrip(op, {
    cfg: c, now, participants: () => ids,
    fetcher: async () => ({ ok: true, hourly: mk([44, 45, 46], [0, 0, 0], [10, 12, 11]) }),
    notify: { notify: (to, n) => { seen.push({ to, n }); return to.length; } }
  });
  ok(r1.ok === true && r1.warnings.length > 0, 'UJ-NOTIF-11 · فحص النقلة بيرجّع تحذيرات', r1);
  ok(seen.length >= 1, 'UJ-NOTIF-11 · الإشعار اتبعت فعلًا');
  const first = seen[0] || { to: [], n: {} };
  ok(first.to.length === ids.length && first.to.indexOf(11) >= 0 && first.to.indexOf(12) >= 0 && first.to.indexOf(13) >= 0, 'UJ-NOTIF-11 · الإشعار رايح لكل أطراف النقلة', first.to);
  ok(!('kind' in (first.n || {})) || first.n.kind !== 'call', 'UJ-NOTIF-11 · الإشعار مش مكالمة', first.n && first.n.kind);
  ok(/\/chat\.html\?op=/.test(String(first.n && first.n.url)), 'UJ-NOTIF-11 · الإشعار بيفتح محادثة النقلة', first.n && first.n.url);

  // نفس النقلة ونفس المقياس في نفس اليوم: مفيش تكرار
  const r2 = await W.checkTrip(op, {
    cfg: c, now, participants: () => ids,
    fetcher: async () => ({ ok: true, hourly: mk([44, 45, 46], [0, 0, 0], [10, 12, 11]) }),
    notify: { notify: (to) => { seen.push({ to, n: {} }); return to.length; } }
  });
  ok(r2.sent === 0, 'UJ-NOTIF-11 · مفيش تنبيه مكرر لنفس النقلة والمقياس في نفس اليوم', r2.sent);

  // ٥) فشل المزوّد: مفيش رمي، النقلة ما تتأثرش
  let threw = false;
  try {
    const r3 = await W.checkTrip(op, { cfg: c, now, participants: () => ids, fetcher: async () => ({ ok: false, error: 'timeout' }), notify: { notify: () => 0 } });
    ok(r3.ok === false && /timeout/.test(String(r3.error)), 'UJ-NOTIF-11 · فشل المزوّد بيرجع خطأ مسجّل مش استثناء', r3);
  } catch (e) { threw = true; }
  ok(threw === false, 'UJ-NOTIF-11 · فشل المزوّد مايكسرش النقلة (مفيش throw)');
  let t3 = null, tThrew = false;
  try {
    t3 = await W.tick({ force: true, cfg: c, engine: { computeAll: () => ({ maps: { ops: new Map([['OP-T2', { code: 'OP-T2', status: 'جاري التنفيذ', to_lat: 30, to_lng: 31 }]]) } }) }, fetcher: async () => { throw new Error('boom'); }, participants: () => ids, notify: { notify: () => 0 } });
  } catch (e) { tThrew = true; }
  ok(tThrew === false && t3 && t3.ran === true, 'UJ-NOTIF-11 · الدورة بتكمل لو المزوّد وقع', t3);
  ok(!/throw new Error/.test(W_SRC.split('function start')[0].split('function checkTrip')[1] || ''), 'UJ-NOTIF-11 · checkTrip مش بيرمي');

  // ٦) النداء نفسه بيرجع {ok:false} من غير استثناء على دومين غلط
  const fr = await W.fetchForecast(30, 31, { timeout_ms: 800 });
  ok(fr && typeof fr.ok === 'boolean', 'UJ-NOTIF-11 · fetchForecast بيرجع نتيجة مش استثناء', fr && fr.error);

  // ٧) الربط بالسيرفر: الجوب بيبدأ مع الباك-جراوند
  ok(/require\('\.\/weather'\)\.start\(\)/.test(S_SRC), 'UJ-NOTIF-11 · الجوب متسجل في startBackground');
  ok(/MIN_GAP_MS/.test(W_SRC) && /60 \* 60 \* 1000/.test(W_SRC), 'UJ-NOTIF-11 · الفحص مرة كل ساعة على الأكثر');

  done('UJ-NOTIF-11');
})();
