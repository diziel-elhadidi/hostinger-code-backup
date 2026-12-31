'use strict';
// monitor/watchdog.js — مراقب برّه عملية السيرفر (TG-02).
//
// العيب القديم: المراقبة جوّه نفس العملية اللي بتراقبها (monitor/index.js بيتشغّل من
// startBackground)، فلو Node وقع أو العملية اتقتلت، مفيش حاجة تبعت تنبيه — الصمت نفسه
// هو العطل. وكمان الرجوع (monitor/index.js:59-64) كان بيقفل الحوادث من غير أي رسالة.
//
// الحل: عملية مستقلة تمامًا، بتضرب /api/health من برّه، وبتبعت على غرفة التحكم
// (monitor/tg.js — نفس البوت المستقل بتاع TG-01) لما الموقع يقع ولما يرجع.
// مابتـrequireش db ولا server — لازم تشتغل والسيرفر واقف.
//
// التشغيل (من الـcron أو systemd، مش من داخل السيرفر):
//   */2 * * * *  cd /path/to/repo && node monitor/watchdog.js --once
// أو حلقة مستمرة:
//   node monitor/watchdog.js
//
// الإعداد:
//   WATCHDOG_URL            افتراضي https://dashboard.diziel.app/api/health
//   WATCHDOG_INTERVAL_MS    افتراضي 60000 (٢٠ ثانية كحد أدنى)
//   WATCHDOG_TIMEOUT_MS     افتراضي 10000
//   WATCHDOG_FAIL_THRESHOLD افتراضي 2 — فشلتين ورا بعض = تنبيه (عشان ما نزعجش على نتشة)
//   WATCHDOG_STATE_FILE     افتراضي <DATA_DIR>/watchdog-state.json
//   MONITOR_TELEGRAM_TOKEN · MONITOR_CHAT_ID  (نفس بوت غرفة التحكم)
const fs = require('node:fs');
const path = require('node:path');
const tg = require('./tg');

const DEFAULT_URL = 'https://dashboard.diziel.app/api/health';

function num(env, k, dflt, min) {
  const n = Number(env[k] || dflt);
  const v = Number.isFinite(n) ? n : dflt;
  return min != null && v < min ? min : v;
}

function settings(env) {
  const e = env || process.env;
  return {
    url: String(e.WATCHDOG_URL || DEFAULT_URL),
    interval_ms: num(e, 'WATCHDOG_INTERVAL_MS', 60000, 20000),
    timeout_ms: num(e, 'WATCHDOG_TIMEOUT_MS', 10000, 1000),
    fail_threshold: num(e, 'WATCHDOG_FAIL_THRESHOLD', 2, 1),
  };
}

function stateFile(env) {
  const e = env || process.env;
  return String(e.WATCHDOG_STATE_FILE || path.join(e.DATA_DIR || path.join(__dirname, '..', 'data'), 'watchdog-state.json'));
}

function loadState(file) {
  try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; }
}

function saveState(file, st) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(st), { mode: 0o600 }); } catch (e) { /* الحالة اختيارية */ }
}

// فحص واحد من برّه: نجاح = رد أقل من ٥٠٠ و json.ok مش false
async function probe(o) {
  const s = settings(o && o.env);
  const f = (o && o.fetch) || global.fetch;
  const started = Date.now();
  try {
    const r = await f(s.url, { method: 'GET', headers: { 'cache-control': 'no-cache', 'x-watchdog': '1' }, signal: AbortSignal.timeout(s.timeout_ms) });
    const status = Number((r && r.status) || 0);
    let j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    // ٢٢ ديسمبر: degraded = خدمة متعثرة (كوتة/نسخة/ذاكرة) — كان بيتعدّى كأنه سليم.
    const degraded = !!(j && j.status === 'degraded');
    const ok = status > 0 && status < 500 && !(j && (j.ok === false || j.status === 'degraded'));
    const reason = ok ? '' : (degraded ? 'degraded — الموقع بيرد بس فيه فحص فاشل' + (j && j.note ? ' (' + String(j.note).slice(0, 90) + ')' : '') : ('status ' + status + (j && j.status ? ' · ' + j.status : '')));
    return { ok, status, degraded, ms: Date.now() - started, sha: (j && j.sha) || null, reason };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - started, sha: null, reason: String((e && e.message) || e).slice(0, 160) };
  }
}

function when(iso) {
  const t = Date.parse(String(iso || ''));
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 60 ? m + ' دقيقة' : Math.round(m / 60) + ' ساعة';
}

// دورة واحدة: فحص → قرار → تنبيه (مرة واحدة لكل تحوّل)
// opts: { env, fetch, state_file }
async function run(opts) {
  const o = opts || {};
  const env = o.env || process.env;
  const s = settings(env);
  const file = o.state_file || stateFile(env);
  const st = loadState(file);
  const p = await probe(o);
  const out = { ok: p.ok, status: p.status, degraded: !!p.degraded, reason: p.reason, fails: Number(st.fails || 0), down: !!st.down, alerted: null };

  if (p.ok) {
    if (st.down) {
      const downFor = when(st.down_since);
      const r = await tg.send('✅ الموقع رجع شغال\n' + s.url + '\nالعطل استمر: ' + (downFor || 'غير معروف') + (p.sha ? '\nالنسخة: ' + p.sha : ''), o);
      out.alerted = 'recovered';
      out.via = r.via;
      out.down = false;
      out.fails = 0;
    } else {
      out.fails = 0;
    }
    saveState(file, { fails: out.fails, down: false, down_since: null, last_ok: new Date().toISOString(), last_check: new Date().toISOString() });
    return out;
  }

  out.fails = Number(st.fails || 0) + 1;
  if (!st.down && out.fails >= s.fail_threshold) {
    const head = p.degraded ? '⚠️ خدمة متعثرة — الموقع بيرد بس فيه فحص فاشل' : '🚨 الموقع واقف أو مش بيرد';
    const r = await tg.send(head + '\n' + s.url + '\nالسبب: ' + p.reason + '\nعدد الفحوصات الفاشلة ورا بعض: ' + out.fails, o);
    out.alerted = 'down';
    out.via = r.via;
    out.down = true;
    saveState(file, { fails: out.fails, down: true, down_since: new Date().toISOString(), last_ok: st.last_ok || null, last_check: new Date().toISOString() });
    return out;
  }

  out.down = !!st.down;
  saveState(file, Object.assign({}, st, { fails: out.fails, last_check: new Date().toISOString() }));
  return out;
}

function log(msg) { try { console.log('[watchdog] ' + msg); } catch (e) { /* بدون كونسول */ } }

if (require.main === module) {
  const once = process.argv.indexOf('--once') > 0;
  const step = async () => {
    try {
      const r = await run({});
      log((r.ok ? 'OK' : 'DOWN') + ' fails=' + r.fails + (r.alerted ? ' alert=' + r.alerted + ' via=' + (r.via || '-') : '') + (r.reason ? ' (' + r.reason + ')' : ''));
    } catch (e) { log('ERR ' + String((e && e.message) || e)); }
  };
  if (once) { step().then(() => process.exit(0)); }
  else { step(); setInterval(step, settings(process.env).interval_ms).unref(); }
}

module.exports = { run, probe, settings, stateFile, loadState, saveState, DEFAULT_URL };
