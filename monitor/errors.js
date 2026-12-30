'use strict';
// monitor/errors.js — عدّاد أخطاء 5xx + تنبيه غرفة التحكم (TG-03).
//
// العيب القديم: مفيش عدّاد 5xx خالص. procsafe.js:18 بيكتب api-errors.log بس، والنداءات
// الوحيدة لـmonitor/alert.js كانت من monitor/index.js:48 و ops/agent_roster.js:568 —
// يعني ١١ خطأ ٥٠٠ في ٥ دقايق كان بيمرّ في صمت تام (الملف بيكبر ومحدش شايفه).
//
// الحل: نافذة زمنية في الذاكرة (٥ دقايق افتراضيًا) بتعدّ كل رد 5xx من الـAPI،
// وأول ما العدد يوصل الحد (١٠ افتراضيًا) بيتبعت تنبيه واحد على غرفة التحكم فيه العدد
// وأكتر المسارات تكرارًا، وبعدها تهدئة لحد ما النافذة تعدّي.
//
// الإعداد: MONITOR_5XX_WINDOW_MS (300000) · MONITOR_5XX_THRESHOLD (10) · MONITOR_5XX_COOLDOWN_MS (300000)
const DEF = { window_ms: 5 * 60 * 1000, threshold: 10, cooldown_ms: 5 * 60 * 1000 };

let hits = [];        // { at, url, ref }
let lastAlertAt = 0;

function n(env, k, dflt, min) {
  const v = Number((env || process.env)[k] || dflt);
  const x = Number.isFinite(v) ? v : dflt;
  return min != null && x < min ? min : x;
}

function cfg(env) {
  return {
    window_ms: n(env, 'MONITOR_5XX_WINDOW_MS', DEF.window_ms, 10000),
    threshold: n(env, 'MONITOR_5XX_THRESHOLD', DEF.threshold, 1),
    cooldown_ms: n(env, 'MONITOR_5XX_COOLDOWN_MS', DEF.cooldown_ms, 0),
  };
}

function reset() { hits = []; lastAlertAt = 0; }

function prune(now, windowMs) { hits = hits.filter((h) => now - h.at <= windowMs); }

function count(now, env) { prune(Number(now || Date.now()), cfg(env).window_ms); return hits.length; }

function topUrls(limit) {
  const m = new Map();
  for (const h of hits) m.set(h.url, (m.get(h.url) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, Number(limit || 5));
}

function defaultSend(opts) { return require('./alert').send(opts); }

// opts: { status, url, ref, msg, now, env, send }
async function record(opts) {
  const o = opts || {};
  const status = Number(o.status || 0);
  if (!(status >= 500)) return { counted: false };
  const now = Number(o.now || Date.now());
  const env = o.env || process.env;
  const c = cfg(env);
  prune(now, c.window_ms);
  hits.push({ at: now, url: String(o.url || '').slice(0, 200), ref: String(o.ref || '').slice(0, 40) });
  const total = hits.length;
  if (total < c.threshold) return { counted: true, count: total, alerted: false };
  if (lastAlertAt && now - lastAlertAt < c.cooldown_ms) return { counted: true, count: total, alerted: false, cooldown: true };
  lastAlertAt = now;
  const mins = Math.round(c.window_ms / 60000);
  const body = ['عدد أخطاء 5xx: ' + total + ' في ' + mins + ' دقيقة', 'أكتر المسارات: ']
    .concat(topUrls().map(([u, k]) => '• ' + u + ' — ' + k))
    .concat(o.msg ? ['آخر خطأ: ' + String(o.msg).slice(0, 200)] : [])
    .concat(o.ref ? ['مرجع آخر خطأ: ' + o.ref] : [])
    .join('\n');
  const send = o.send || defaultSend;
  let res = null;
  try { res = await send({ key: 'monitor:5xx', level: 'critical', title: 'أخطاء 5xx متكررة', body, dedupe_minutes: 0, now }); }
  catch (e) { res = { error: String((e && e.message) || e) }; }
  return { counted: true, count: total, alerted: true, send: res };
}

module.exports = { record, count, reset, topUrls, cfg, DEF };
