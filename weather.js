'use strict';
// weather.js — UJ-NOTIF-11 / 11.3 / 11.5: تنبيه طقس على النقلات.
// قرار محمد (رسالة 282187827، ٢٨ ديسمبر ٢٠٢٦، عبر Main):
//   ١) المزوّد Open-Meteo — مجاني، بلا مفتاح وبلا تسجيل. مفيش مزوّد مدفوع.
//   ٢) المقاييس: حرارة · أمطار · رياح. مفيش غيرهم.
//   ٣) المستلمين: كل المعنيين بالبضاعة داخلة وخارجة — أي طرف على النقلة (عميل · مورد/مالك · سواق · تشغيل).
//      مفيش قايمة ثابتة: بناخد أطراف النقلة نفسها من chat.participants.
//   ٤) إشعار فقط. مفيش مكالمة صوتية ولا SMS.
//   ٥) العتبات الافتراضية في الإعدادات (weather_alerts) وبتتغيّر من الشاشة، كل واحدة لوحدها.
//   ٦) مفيش مفتاح API في الكود. ولو الخدمة وقعت: بنسجّل ونرجع — النقلة ما تتأثرش ومفيش خطأ للمستخدم.
const D = require('./db');
const https = require('node:https');

const PROVIDER = 'https://api.open-meteo.com/v1/forecast';
const DEFAULTS = { enabled: true, wind_kmh: 40, rain_mm: 2, temp_high: 42, temp_low: 5, horizon_h: 12 };
const KEY = 'weather_alerts';
const LAST = 'weather_last_run';
const MIN_GAP_MS = 60 * 60 * 1000;          // فحص كل ساعة على الأكثر — الطقس ما بيتغيرش أسرع من كده
const BUSY = ['تم التسليم', 'مقفلة مالياً', 'ملغاة'];   // زي radar.emptyTrucks: النقلة خلصت

function ensure() {
  try {
    D.db.exec(`CREATE TABLE IF NOT EXISTS weather_alerts(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      op TEXT NOT NULL, metric TEXT NOT NULL, day TEXT NOT NULL,
      value REAL, threshold REAL, at TEXT NOT NULL, users INTEGER NOT NULL DEFAULT 0,
      UNIQUE(op, metric, day))`);
    D.db.exec('CREATE INDEX IF NOT EXISTS weather_alerts_op ON weather_alerts(op)');
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'weather.ensure' }); } catch (x) { } }
  return true;
}

const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
function num(v, dflt) { const n = NI.toNum(v); return n == null ? dflt : n; }
function cfg() {
  let s = {};
  try { s = (D.getSettings() || {})[KEY] || {}; } catch (e) { s = {}; }
  return {
    enabled: s.enabled === undefined ? DEFAULTS.enabled : !!s.enabled,
    wind_kmh: num(s.wind_kmh, DEFAULTS.wind_kmh),
    rain_mm: num(s.rain_mm, DEFAULTS.rain_mm),
    temp_high: num(s.temp_high, DEFAULTS.temp_high),
    temp_low: num(s.temp_low, DEFAULTS.temp_low),
    horizon_h: num(s.horizon_h, DEFAULTS.horizon_h)
  };
}
function setCfg(patch) {
  const cur = cfg();
  const next = {
    enabled: patch && patch.enabled !== undefined ? !!patch.enabled : cur.enabled,
    wind_kmh: num(patch && patch.wind_kmh, cur.wind_kmh),
    rain_mm: num(patch && patch.rain_mm, cur.rain_mm),
    temp_high: num(patch && patch.temp_high, cur.temp_high),
    temp_low: num(patch && patch.temp_low, cur.temp_low),
    horizon_h: num(patch && patch.horizon_h, cur.horizon_h)
  };
  D.setSetting(KEY, next);
  return next;
}

function url(lat, lng, horizon) {
  const days = Math.max(1, Math.min(16, Math.ceil((horizon || DEFAULTS.horizon_h) / 24) + 1));
  return PROVIDER + '?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lng)
    + '&hourly=temperature_2m,precipitation,wind_speed_10m&forecast_days=' + days
    + '&timezone=Africa%2FCairo&wind_speed_unit=kmh';
}

// نداء المزوّد. مفيش مفتاح ومفيش مكتبة خارجية. أي فشل بيرجع {ok:false} — مش بيرمي.
function fetchForecast(lat, lng, opts) {
  const o = opts || {};
  const timeout = o.timeout_ms == null ? 7000 : o.timeout_ms;
  const u = url(lat, lng, o.horizon_h);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    let req;
    try {
      req = https.get(u, { timeout }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return finish({ ok: false, error: 'HTTP ' + res.statusCode }); }
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (c) => { buf += c; if (buf.length > 2 * 1024 * 1024) { try { req.destroy(); } catch (e) { } finish({ ok: false, error: 'response too large' }); } });
        res.on('end', () => {
          try { const j = JSON.parse(buf); finish({ ok: true, hourly: (j && j.hourly) || null }); }
          catch (e) { finish({ ok: false, error: 'bad json' }); }
        });
      });
      req.on('timeout', () => { try { req.destroy(); } catch (e) { } finish({ ok: false, error: 'timeout' }); });
      req.on('error', (e) => finish({ ok: false, error: String((e && e.message) || e) }));
    } catch (e) { finish({ ok: false, error: String((e && e.message) || e) }); }
  });
}

// المقاييس التلاتة بس. بيرجّع أول ساعة بتعدّي العتبة لكل مقياس.
function evaluate(hourly, c, nowMs) {
  const out = [];
  if (!hourly || !Array.isArray(hourly.time)) return out;
  const now = nowMs == null ? Date.now() : nowMs;
  const until = now + (num(c && c.horizon_h, DEFAULTS.horizon_h) * 3600 * 1000);
  const hit = {};
  for (let i = 0; i < hourly.time.length; i++) {
    const t = Date.parse(String(hourly.time[i]) + (String(hourly.time[i]).length <= 10 ? 'T00:00:00' : ''));
    if (!Number.isFinite(t) || t < now - 3600 * 1000 || t > until) continue;
    const temp = Number((hourly.temperature_2m || [])[i]);
    const rain = Number((hourly.precipitation || [])[i]);
    const wind = Number((hourly.wind_speed_10m || [])[i]);
    const add = (metric, value, threshold) => { if (!hit[metric]) { hit[metric] = 1; out.push({ metric, value, threshold, at: String(hourly.time[i]) }); } };
    if (Number.isFinite(wind) && wind > c.wind_kmh) add('wind', wind, c.wind_kmh);
    if (Number.isFinite(rain) && rain > c.rain_mm) add('rain', rain, c.rain_mm);
    if (Number.isFinite(temp) && temp > c.temp_high) add('temp_high', temp, c.temp_high);
    if (Number.isFinite(temp) && temp < c.temp_low) add('temp_low', temp, c.temp_low);
  }
  return out;
}

const METRIC_AR = { wind: 'رياح شديدة', rain: 'أمطار', temp_high: 'حرارة عالية', temp_low: 'برودة' };
const METRIC_EN = { wind: 'High wind', rain: 'Rain', temp_high: 'High temperature', temp_low: 'Low temperature' };
function unitOf(metric) { return metric === 'wind' ? ' كم/س' : metric === 'rain' ? ' مم/س' : '°'; }
function label(o) {
  try { return require('./notifytext').tripLabel(o).ar || String(o.code || ''); } catch (e) { return String((o && o.code) || ''); }
}

function coordsOf(o) {
  try {
    const t = D.db.prepare('SELECT lat,lng FROM truck_positions WHERE truck=?').get(String(o.truck || ''));
    if (t && Number.isFinite(Number(t.lat)) && Number.isFinite(Number(t.lng))) return { lat: +t.lat, lng: +t.lng, source: 'truck' };
  } catch (e) { }
  for (const k of [['to_lat', 'to_lng'], ['from_lat', 'from_lng']]) {
    const la = Number(o[k[0]]), ln = Number(o[k[1]]);
    if (Number.isFinite(la) && Number.isFinite(ln) && (la || ln)) return { lat: la, lng: ln, source: k[0] };
  }
  return null;
}

function dayOf(iso) { return String(iso || '').slice(0, 10) || String(D.now()).slice(0, 10); }

// فحص نقلة واحدة: بيرجّع التحذيرات + مين اتبعتله. مفيش رمي — أي فشل في المزوّد بيرجع error.
async function checkTrip(o, opts) {
  const o2 = opts || {};
  const c = o2.cfg || cfg();
  const op = String((o && o.code) || '');
  if (!op) return { op, ok: false, error: 'no code' };
  const pos = coordsOf(o);
  if (!pos) return { op, ok: false, error: 'no coords', warnings: [] };
  const fetcher = o2.fetcher || fetchForecast;
  const r = await fetcher(pos.lat, pos.lng, { horizon_h: c.horizon_h, timeout_ms: o2.timeout_ms });
  if (!r || !r.ok) return { op, ok: false, error: (r && r.error) || 'provider failed', warnings: [] };
  const warnings = evaluate(r.hourly, c, o2.now);
  if (!warnings.length) return { op, ok: true, coords: pos, warnings: [] };
  ensure();
  const NT = o2.notify || require('./notify');
  const ids = (o2.participants || require('./chat').participants)(o).map((x) => x.id).filter(Boolean);
  let sent = 0;
  for (const w of warnings) {
    const day = dayOf(w.at);
    let fresh = true;
    try {
      const r2 = D.db.prepare('INSERT OR IGNORE INTO weather_alerts(op,metric,day,value,threshold,at,users) VALUES(?,?,?,?,?,?,?)').run(op, w.metric, day, w.value, w.threshold, D.now(), ids.length);
      fresh = !!(r2 && r2.changes);
    } catch (e) { fresh = false; }
    if (!fresh) continue;   // اتبعت قبل كده النهاردة لنفس النقلة ونفس المقياس
    if (ids.length) {
      try {
        NT.notify(ids, {
          title: 'تنبيه طقس — ' + label(o),
          title_en: 'Weather alert — ' + String(op),
          body: (METRIC_AR[w.metric] || w.metric) + ': ' + Math.round(w.value * 10) / 10 + unitOf(w.metric) + ' (الحد ' + w.threshold + ')' + (w.at ? ' — ' + String(w.at).slice(11, 16) : ''),
          body_en: (METRIC_EN[w.metric] || w.metric) + ': ' + Math.round(w.value * 10) / 10 + unitOf(w.metric) + ' (limit ' + w.threshold + ')',
          url: '/chat.html?op=' + encodeURIComponent(op),
          tag: 'weather-' + op + '-' + w.metric + '-' + day,
          type: 'weather'   // نوع مستقل بتفضيلاته — ما يتقفلش مع تفضيلات الرحلات
        });
        sent++;
      } catch (e) { try { require('./notifyfail').record({ module: 'weather', ref: op }, e); } catch (x) { } }
    }
  }
  return { op, ok: true, coords: pos, warnings, sent };
}

function lastRun() {
  try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(LAST); if (!r || r.v == null) return null; let v = r.v; try { v = JSON.parse(v); } catch (e) { } const t = Date.parse(String(v)); return Number.isFinite(t) ? t : null; } catch (e) { return null; }
}
function due(nowMs) { const l = lastRun(); const n = nowMs == null ? Date.now() : nowMs; return !l || (n - l) >= MIN_GAP_MS; }

async function tick(opts) {
  const o = opts || {};
  const c = o.cfg || cfg();
  if (!c.enabled) return { ran: false, reason: 'تنبيه الطقس مقفول من الإعدادات' };
  const nowMs = o.now == null ? Date.now() : o.now;
  if (o.force !== true && !due(nowMs)) return { ran: false, reason: 'اتشغّل من أقل من ساعة' };
  try { D.setSetting(LAST, new Date(nowMs).toISOString()); } catch (e) { }
  let trips = [];
  try {
    const K = o.engine || require('./compute');
    const cc = K.computeAll();
    trips = Array.from(cc.maps.ops.values()).filter((x) => x && x.code && !BUSY.includes(String(x.status || '')));
  } catch (e) { return { ran: true, error: String((e && e.message) || e), trips: 0, sent: 0 }; }
  let sent = 0, errors = 0, warned = 0;
  for (const t of trips) {
    try {
      const r = await checkTrip(t, Object.assign({}, o, { cfg: c, now: nowMs }));
      if (!r.ok) { errors++; continue; }
      if (r.warnings && r.warnings.length) { warned++; sent += (r.sent || 0); }
    } catch (e) { errors++; }
  }
  return { ran: true, trips: trips.length, warned, sent, errors };
}

function start(opts) {
  const o = opts || {}; const log = o.log || ((m) => { try { console.log(m); } catch (e) { } });
  const run = () => { try { Promise.resolve(tick(o)).then((r) => { if (r && r.ran) log('weather: ' + JSON.stringify(r)); }).catch((e) => log('weather ERR ' + (e && e.message))); } catch (e) { log('weather ERR ' + (e && e.message)); } };
  const t1 = setTimeout(run, o.delay_ms == null ? 120000 : o.delay_ms); if (t1 && t1.unref) t1.unref();
  const t2 = setInterval(run, o.interval_ms == null ? 60 * 60 * 1000 : o.interval_ms); if (t2 && t2.unref) t2.unref();
  return { stop: () => { try { clearTimeout(t1); clearInterval(t2); } catch (e) { } } };
}

module.exports = { PROVIDER, DEFAULTS, ensure, cfg, setCfg, url, fetchForecast, evaluate, coordsOf, checkTrip, tick, start, due, METRIC_AR, METRIC_EN };
