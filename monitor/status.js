'use strict';
// monitor/status.js — لقطة حالة المراقبة للقراءة من برّه (طلب main ٢٢ ديسمبر).
//
// المراقب اليومي بيشتغل من برّه ومش عنده وصول للسيرفر، فمحتاج يشوف: آخر فحص للمراقب،
// عدّاد 5xx، فشل الإشعارات آخر ٢٤ ساعة، نسخة النشر، والبيئة — كلها قراءة بس.
// كل رقم جاي من مصدره: monitor/watchdog.js (ملف الحالة) · monitor/errors.js (النافذة) ·
// جدول notify_failures · BUILD_SHA.
const fs = require('node:fs');
const wd = require('./watchdog');
const errors = require('./errors');

function envName(D, env) {
  const e = env || process.env;
  try {
    const eg = require('../envguard');
    const r = eg.check({ dataDir: (D && D.DATA_DIR) || e.DATA_DIR });
    if (r && r.codeEnv) return r.codeEnv;
    if (r && r.dataEnv) return r.dataEnv;
    if (r && r.drill) return 'drill';
  } catch (x) { /* الحارس مش متاح — نرجع للمتغير */ }
  return String(e.APP_ENV || e.NODE_ENV || 'unknown');
}

function watchdogBlock(D, env) {
  const e = env || process.env;
  const file = wd.stateFile(e);
  const st = wd.loadState(file);
  const s = wd.settings(e);
  return {
    last_check_at: st.last_check || null,
    last_alert_at: st.down_since || null,
    consecutive_failures: Number(st.fails || 0),
    down: !!st.down,
    last_ok_at: st.last_ok || null,
    url: s.url,
    fail_threshold: s.fail_threshold,
    state_file: file,
    state_file_exists: (() => { try { return fs.existsSync(file); } catch (x) { return false; } })(),
  };
}

function errorsBlock(now, env) {
  const c = errors.cfg(env);
  const top = errors.topUrls(5).map(([path, count]) => ({ path, count }));
  return { window_minutes: Math.round(c.window_ms / 60000), threshold: c.threshold, count: errors.count(now, env), top_paths: top };
}

function notifyBlock(D, now) {
  const out = { last_24h: 0, last_row: null };
  try {
    const since = new Date(Number(now || Date.now()) - 24 * 3600 * 1000).toISOString();
    out.last_24h = Number(D.db.prepare('SELECT COUNT(*) c FROM notify_failures WHERE at>=?').get(since).c) || 0;
    out.last_row = D.db.prepare('SELECT * FROM notify_failures ORDER BY id DESC LIMIT 1').get() || null;
  } catch (e) { out.error = String((e && e.message) || e).slice(0, 120); }
  return out;
}

// opts: { D, sha, env, now }
function snapshot(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  const env = o.env || process.env;
  const now = Number(o.now || Date.now());
  return {
    watchdog: watchdogBlock(D, env),
    errors_5xx: errorsBlock(now, env),
    notify_failures: notifyBlock(D, now),
    release_sha: o.sha || null,
    // 2026-12-22 (طلب main): حقائق شجرة النشر — الحارس الخارجي بيقراها من الـAPI مش من شل.
    // قراية بس · كاش دقيقة · null لو git مش متاح أو مش ريبو.
    ...require('./tree').treeFacts({ now: now }),
    env: envName(D, env),
    at: new Date(now).toISOString(),
  };
}

module.exports = { snapshot, envName, watchdogBlock, errorsBlock, notifyBlock };
