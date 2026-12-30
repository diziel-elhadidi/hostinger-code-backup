'use strict';
// monitor/daily-report.js — التقرير اليومي بدل الوكيل اليومي (قرار main ٢٢ ديسمبر ٢٠٢٦).
//
// الوكيل اليومي كان بيعمل لقطة كل يوم وبيبعت رسالة. ده بقى كود في السيرفر:
//   • بيجمع من مصادرها الحقيقية: نسخة النشر · البيئة · عمر التشغيل · أخطاء 5xx آخر ٢٤ ساعة
//     (من api-errors.log) · حالة المراقب (ملف حالة watchdog) · آخر نسخة احتياطية
//     (backups-archive/latest.json) · الحوادث المفتوحة · البنود الفاشلة في آخر تشغيل للاختبارات
//     (test/regression/regression-report.json).
//   • بيبعت رسالة واحدة على غرفة التحكم من monitor/tg.js — فحارس الـstaging بيمنعه على التيست.
//   • بيكتب صف في daily_report (يوم · sha · كل الأرقام) عشان يبقى تاريخ مش لقطة لحظة.
//   • على DZ_STAGING_NO_JOBS=1 مبيشتغلش خالص.
//
// التشغيل: monitor/daily-report.js --once (من الكرون) أو start() جوّه التطبيق (٨ الصبح بتوقيت القاهرة).
const fs = require('node:fs');
const path = require('node:path');
const tg = require('./tg');
const incidents = require('./incidents');
const wd = require('./watchdog');

const REPORT_HOUR_CAIRO = 8;

function cairoNow(now) {
  const d = new Date(Number(now || Date.now()));
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false });
    const p = {}; for (const x of f.formatToParts(d)) p[x.type] = x.value;
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  } catch (e) {
    return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
  }
}

function isStaging(env) { return String((env || process.env).DZ_STAGING_NO_JOBS || '') === '1'; }

function ensure(D) {
  D.db.exec(`CREATE TABLE IF NOT EXISTS daily_report (
    day TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    sha TEXT,
    env TEXT,
    uptime_s INTEGER,
    errors_5xx INTEGER,
    incidents_open INTEGER,
    backup_name TEXT,
    backup_bytes INTEGER,
    backup_at TEXT,
    tests_failed INTEGER,
    tests_total INTEGER,
    watchdog_down INTEGER,
    watchdog_fails INTEGER,
    body TEXT
  )`);
}

function dataDirOf(D, env) { return (D && D.DATA_DIR) || (env || process.env).DATA_DIR || path.join(__dirname, '..', 'data'); }

// أخطاء 5xx آخر ٢٤ ساعة من سجل الأخطاء (سطور مسار الـ500 فيها ref)
function count5xx(dir, now) {
  const since = Number(now || Date.now()) - 24 * 3600 * 1000;
  const out = { count: 0, fatal: 0, file: path.join(dir, 'api-errors.log') };
  let text = '';
  try { text = fs.readFileSync(out.file, 'utf8'); } catch (e) { return out; }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let j = null; try { j = JSON.parse(line); } catch (e) { continue; }
    const at = Date.parse(String(j.at || ''));
    if (!at || at < since) continue;
    if (j.ref) out.count++;
    else if (j.kind) out.fatal++;
  }
  return out;
}

function lastBackup(dir) {
  const file = path.join(dir, 'backups-archive', 'latest.json');
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { name: j.name || null, bytes: Number(j.bytes || j.size || 0) || null, at: j.at || j.built_at || null, sha256: j.sha256 || null, file };
  } catch (e) { return { name: null, bytes: null, at: null, file, error: 'مفيش latest.json' }; }
}

function lastTests() {
  const file = process.env.DZ_TEST_REPORT || path.join(__dirname, '..', 'test', 'regression', 'regression-report.json');
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const failed = j.fail || j.failed || j.failures || [];
    const total = j.total || j.count || (Array.isArray(j.results) ? j.results.length : null);
    return { failed: Array.isArray(failed) ? failed.length : Number(failed || 0), total, at: j.at || j.at_iso || null, file };
  } catch (e) { return { failed: null, total: null, file, error: 'مفيش تقرير اختبارات' }; }
}

function openIncidents(D) {
  try { incidents.ensure(D); return incidents.list(D, 'open').length; } catch (e) { return null; }
}

function fmtBytes(b) {
  if (!b) return '—';
  const mb = b / (1024 * 1024);
  return mb >= 1024 ? (mb / 1024).toFixed(2) + ' جيجا' : mb.toFixed(1) + ' ميجا';
}

function fmtAge(iso, now) {
  const t = Date.parse(String(iso || ''));
  if (!t) return '—';
  const h = Math.round((Number(now || Date.now()) - t) / 3600000);
  return h < 48 ? h + ' ساعة' : Math.round(h / 24) + ' يوم';
}

function buildBody(r) {
  const L = [];
  L.push('📊 التقرير اليومي — ' + r.day);
  L.push('النسخة: ' + (r.sha || '—') + ' · البيئة: ' + r.env);
  L.push('عمر التشغيل: ' + Math.round((r.uptime_s || 0) / 3600) + ' ساعة');
  L.push('أخطاء 5xx آخر ٢٤ ساعة: ' + (r.errors_5xx == null ? 'مش مقروء' : r.errors_5xx) + (r.errors_fatal ? ' (+' + r.errors_fatal + ' سقوط عملية)' : ''));
  L.push('المراقب: ' + (r.watchdog_down ? '⚠️ واقف' : 'سليم') + ' · فشل ورا بعض ' + r.watchdog_fails + (r.watchdog_last_check ? ' · آخر فحص ' + fmtAge(r.watchdog_last_check) : ''));
  L.push('آخر نسخة احتياطية: ' + (r.backup_name || '—') + (r.backup_bytes ? ' · ' + fmtBytes(r.backup_bytes) : '') + (r.backup_at ? ' · من ' + fmtAge(r.backup_at) : ''));
  L.push('حوادث مفتوحة: ' + (r.incidents_open == null ? 'مش مقروء' : r.incidents_open));
  L.push('اختبارات: ' + (r.tests_failed == null ? 'مفيش تقرير تشغيل' : r.tests_failed + ' فاشل' + (r.tests_total ? ' من ' + r.tests_total : '')));
  return L.join('\n');
}

// opts: { D, env, sha, now, send }
function collect(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  const env = o.env || process.env;
  const now = Number(o.now || Date.now());
  const dir = dataDirOf(D, env);
  const { day } = cairoNow(now);
  const st = wd.loadState(wd.stateFile(env));
  const e5 = count5xx(dir, now);
  const bk = lastBackup(dir);
  const ts = lastTests();
  let envName = 'unknown';
  try { envName = require('./status').envName(D, env); } catch (e) { envName = String(env.APP_ENV || 'unknown'); }
  const r = {
    day,
    at: new Date(now).toISOString(),
    sha: o.sha || null,
    env: envName,
    uptime_s: Math.round(process.uptime ? process.uptime() : 0),
    errors_5xx: e5.count,
    errors_fatal: e5.fatal,
    incidents_open: openIncidents(D),
    backup_name: bk.name,
    backup_bytes: bk.bytes,
    backup_at: bk.at,
    tests_failed: ts.failed,
    tests_total: ts.total,
    watchdog_down: !!st.down,
    watchdog_fails: Number(st.fails || 0),
    watchdog_last_check: st.last_check || null,
  };
  r.body = buildBody(r);
  // بند DAILY-PLAN (٢٥ ديسمبر): التقرير الصباحي بياخد خطة اليوم كمان — مهام اليوم والمتأخرة والعاجلة.
  try { r.body += '\n\n' + require('./dayplan').morning({ D }); } catch (e) { try { console.error('dayplan: ' + (e && e.message)); } catch (x) { } }
  return r;
}

// opts: { D, env, sha, now, send, force }
async function run(opts) {
  const o = opts || {};
  const env = o.env || process.env;
  if (isStaging(env)) return { skipped: 'staging' };
  const D = o.D || require('../db');
  ensure(D);
  const r = collect(Object.assign({}, o, { D, env }));
  if (!o.force) {
    let exists = null; try { exists = D.db.prepare('SELECT day FROM daily_report WHERE day=?').get(r.day); } catch (e) { exists = null; }
    if (exists) return { skipped: 'already', day: r.day };
  }
  const send = o.send || ((t) => tg.send(t, o));
  let res = null;
  try { res = await send(r.body); } catch (e) { res = { ok: false, error: String((e && e.message) || e) }; }
  try {
    D.db.prepare('INSERT OR REPLACE INTO daily_report(day,at,sha,env,uptime_s,errors_5xx,incidents_open,backup_name,backup_bytes,backup_at,tests_failed,tests_total,watchdog_down,watchdog_fails,body) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.day, r.at, r.sha, r.env, r.uptime_s, r.errors_5xx, r.incidents_open, r.backup_name, r.backup_bytes, r.backup_at, r.tests_failed, r.tests_total, r.watchdog_down ? 1 : 0, r.watchdog_fails, r.body);
  } catch (e) { /* الصف تاريخ — لو فشل ما نكسرش التقرير */ }
  return { sent: !!(res && res.ok), via: res && res.via, day: r.day, report: r };
}

function start(opts) {
  const o = opts || {};
  const fire = () => { try { const c = cairoNow(); if (c.hour !== REPORT_HOUR_CAIRO) return; run(o).catch(() => {}); } catch (e) { /* ما نكسرش الخلفية */ } };
  setInterval(fire, 5 * 60 * 1000).unref();
  setTimeout(fire, 45000).unref();
  return { hour_cairo: REPORT_HOUR_CAIRO };
}

if (require.main === module) {
  // --review: مراجعة آخر اليوم (نفس البيانات، زاوية تانية) — بتطبع بس، مش بتبعت تقرير جديد
  if (process.argv.includes('--review')) {
    try { console.log(require('./dayplan').review({ D: require('../db') })); process.exit(0); }
    catch (e) { console.error(String((e && e.message) || e)); process.exit(1); }
  }
  run({}).then((r) => { console.log(JSON.stringify({ sent: r.sent, via: r.via, skipped: r.skipped, day: r.day })); process.exit(0); }).catch((e) => { console.error(String((e && e.message) || e)); process.exit(1); });
}

module.exports = { run, collect, start, buildBody, count5xx, lastBackup, lastTests, cairoNow, ensure, REPORT_HOUR_CAIRO };
