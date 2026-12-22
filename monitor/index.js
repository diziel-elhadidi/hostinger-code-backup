'use strict';
// monitor/index.js — حلقة المراقبة (بند 388): فحص → عيّنة → تنبيه لغرفة التحكم → حادثة → إغلاق تلقائي عند الرجوع.
// التشغيل: start() كل دقيقة من startBackground، أو كرون عبر /api/monitor/tick بتوكن.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const probe = require('./probe');
const uptime = require('./uptime');
const alerts = require('./alert');
const incidents = require('./incidents');

// ٢٢ ديسمبر: الفحص بقى بيضرب الدومين (٣ طلبات كل دورة) بدل اللوكال. الافتراضي بقى دقيقتين
// عشان مايبقاش ترافيك ملحوظ على الاستضافة ولا يتخانق مع أي حد على المعدل — MONITOR_INTERVAL_MS=60000 يرجّعه دقيقة.
const INTERVAL_MS = () => {
  const n = Number(process.env.MONITOR_INTERVAL_MS || 120000);
  return n >= 15000 ? n : 120000;   // أقل من ١٥ ثانية = حِمل على السيرفر بلا فايدة
};

const tokenFile = require('./token').tokenFile;   // 2026-12-22: مسار التوكن في مكان واحد (monitor/token.js)

function tickToken(D) {
  const f = tokenFile(D);
  try { const t = fs.readFileSync(f, 'utf8').trim(); if (t.length >= 32) return t; } catch (e) { /* أول مرة */ }
  fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
  const t = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(f, t, { mode: 0o600, flag: 'wx' });
  return fs.readFileSync(f, 'utf8').trim();
}

function failureBody(p) {
  const lines = p.checks.filter((c) => c.ok === false).map((c) => '• ' + (probe.LABELS[c.id] || c.id) + ': ' + (c.detail || 'فشل'));
  const steps = incidents.runbook(p.failed);
  const first = steps.checks[0];
  if (first) lines.push('أول خطوة إصلاح: ' + first.steps[0]);
  lines.push('مسار الإصلاح الكامل: ' + steps.doc);
  return lines.join('\n');
}

// دورة واحدة كاملة
// ٢٢ ديسمبر (عيب مقيس): كل دورة فاشلة كانت بتبعت تنبيه وتفتح حادثة. والكوتة بتترنح بين
// warn وchecking كل ٥ دقايق، فالحالة بتلف ok/degraded — تنبيه كل ٥ دقايق = ضوضاء والناس هتطنّشه.
// الحل: حالة محفوظة (monitor-state.json) وعدّاد ورا بعضه في الاتجاهين:
//   • تنبيه واحد لما الفشل يثبت (MONITOR_FAIL_TICKS فحص ورا بعض، افتراضي ٢)
//   • إغلاق + رسالة رجوع لما السلامة تثبت (MONITOR_OK_TICKS، افتراضي ٢)
// والجاهزية بتتحسب على «الموقع بيرد» — الخدمة المتعثرة بتتسجل حادثة وتنبيه، مش توقف.
const FAIL_TICKS = () => Math.max(1, Number(process.env.MONITOR_FAIL_TICKS || 2));
const OK_TICKS = () => Math.max(1, Number(process.env.MONITOR_OK_TICKS || 2));
const ALERT_KEY = 'monitor:failing';

function stateFile(D) { return path.join(D.DATA_DIR, 'monitor-state.json'); }
function loadState(D) {
  try { const j = JSON.parse(fs.readFileSync(stateFile(D), 'utf8')); return (j && typeof j === 'object') ? j : {}; } catch (e) { return {}; }
}
function saveState(D, st) {
  try { fs.mkdirSync(D.DATA_DIR, { recursive: true }); fs.writeFileSync(stateFile(D), JSON.stringify(st), { mode: 0o600 }); } catch (e) { /* الحالة اختيارية */ }
}

async function tick(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  const p = await probe.run(o.probe || {});
  const degraded = p.health_status === 'degraded';
  // عيّنة الجاهزية: «الموقع بيرد». متعثّر لوحده (كوتة/ذاكرة) مش توقف — بيتسجل حادثة وتنبيه.
  const onlyDegraded = degraded && p.failed.length === 1 && p.failed[0] === 'http_health';
  uptime.record(D, { at: p.at, ok: p.ok || onlyDegraded, degraded: onlyDegraded, failed: p.ok ? [] : p.failed, ms: p.duration_ms });
  const out = { at: p.at, ok: p.ok, degraded, failed: p.failed, checks: p.checks.length, incident: null, alert: null, resolved: 0, state: null, transition: null };

  const st = loadState(D);
  const state = st.state === 'fail' ? 'fail' : 'ok';
  st.streak_fail = p.ok ? 0 : Number(st.streak_fail || 0) + 1;
  st.streak_ok = p.ok ? Number(st.streak_ok || 0) + 1 : 0;
  out.state = state;

  if (!p.ok) {
    const labels = p.failed.map((id) => probe.LABELS[id] || id).join(' · ');
    out.incident = incidents.open(D, {
      title: (degraded ? 'خدمة متعثرة: ' : 'عطل: ') + labels,
      failed: p.failed,
      at: p.at,
      severity: p.failed.includes('http_api_guard') ? 'security' : (degraded ? 'warning' : 'critical'),
    });
    if (state !== 'fail' && st.streak_fail >= FAIL_TICKS()) {
      out.alert = await alerts.send(Object.assign({
        D,
        key: ALERT_KEY,
        level: out.incident.severity,
        title: (degraded ? 'خدمة متعثرة (degraded): ' : 'عطل في النظام: ') + labels,
        body: failureBody(p),
      }, o.alert || {}));
      st.state = 'fail'; st.since = st.since || p.at; st.failed = p.failed;
      out.state = 'fail'; out.transition = 'fail';
    } else {
      out.alert = { sent: false, deduped: true, why: state === 'fail' ? 'نفس التحوّل — مفيش تنبيه جديد' : ('لسه بيتأكد: فشل ' + st.streak_fail + ' من ' + FAIL_TICKS()) };
    }
    saveState(D, st);
    return out;
  }

  // رد سليم
  const confirmed = state === 'fail' && st.streak_ok >= OK_TICKS();
  if (state === 'ok' || confirmed) {
    // إغلاق الحوادث المفتوحة (وكمان اللي سايبة من قبل كده) — والتنبيهات المفتوحة
    const stillOpen = incidents.list(D, 'open').concat(incidents.list(D, 'ack'), incidents.list(D, 'repair'));
    // ٢٢ ديسمبر: حادثة مفتوحة قبل كده والفحص سليم = كانت من فحص loopback الخاطئ، مش توقف حقيقي.
    // الإغلاق لازم يقول السبب صريح — حادثة مقفولة من غير تفسير = نفس الكدبة بشكل تاني.
    const HTTP_IDS = ['http_health', 'http_page', 'http_api_guard'];
    const LOOPBACK_NOTE = 'أُغلقت تلقائيًا — كانت بسبب فحص loopback خاطئ (الفحص كان بيضرب 127.0.0.1 والسيرفر مش بيسمع TCP)، مش توقف حقيقي';
    for (const it of stillOpen) {
      const set = String(it.failed || '').split(',').filter(Boolean);
      const loopbackOnly = state === 'ok' && set.length > 0 && set.every((id) => HTTP_IDS.indexOf(id) >= 0);
      incidents.resolve(D, it.id, 'auto', p.at, loopbackOnly ? LOOPBACK_NOTE : 'الفحص رجع سليم — إغلاق تلقائي');
      out.resolved++;
    }
    alerts.ensure(D);
    D.db.prepare("UPDATE ops_alerts SET closed_at=? WHERE closed_at IS NULL AND key LIKE 'monitor:%'").run(p.at);
    if (confirmed) {
      // TG-02: الرجوع بيبعت رسالة — الصمت بعد عطل مش دليل إنه اتصلّح
      const names = stillOpen.map((it) => it.title).slice(0, 5).join(' · ');
      out.alert = await alerts.send(Object.assign({
        D,
        key: 'monitor:recovered',
        level: 'info',
        title: 'النظام رجع سليم',
        body: (names ? 'الحوادث اللي اتقفلت: ' + names + '\n' : '') + 'عدد الحوادث المقفولة: ' + stillOpen.length,
        now: Date.parse(p.at) || Date.now(),
      }, o.alert || {}));
      alerts.close(D, 'monitor:recovered', Date.parse(p.at) || Date.now());
      st.state = 'ok'; st.since = p.at; st.failed = [];
      out.state = 'ok'; out.transition = 'ok';
    }
    saveState(D, st);
    return out;
  }

  out.alert = { sent: false, deduped: true, why: 'لسه بيتأكد من الرجوع: سليم ' + st.streak_ok + ' من ' + OK_TICKS() };
  saveState(D, st);
  return out;
}

function status(D, opts) {
  const o = opts || {};
  const d = D || require('../db');
  const now = Number(o.now || Date.now());
  return {
    at: new Date(now).toISOString(),
    target_pct: uptime.TARGET_PCT,
    availability: {
      h24: uptime.availability(d, { days: 1, now }),
      d7: uptime.availability(d, { days: 7, now }),
      d30: uptime.availability(d, { days: 30, now }),
    },
    incidents: incidents.stats(d, { days: 30, now }),
    open_alerts: alerts.openAlerts(d),
    recent_alerts: alerts.recent(d, 10),
    runbook: 'docs/RUNBOOK-INCIDENTS.md',
  };
}

// endpoint الكرون: توكن في ملف بمجلد البيانات (زي النسخة الليلية) — من غير دخول
async function tickApi(req, res, send, ip) {
  const D = require('../db');
  let tok = String(req.headers['x-monitor-token'] || '');
  if (!tok) { try { tok = new URL(req.url, 'http://x').searchParams.get('token') || ''; } catch (e) { /* مفيش */ } }
  if (!tok || tok !== tickToken(D)) {
    try { D.audit('النظام', 'monitor_tick_denied', 'settings', 'monitor', { ip: String(ip || '').slice(0, 45) }); } catch (e) { /* التدقيق اختياري */ }
    return send(res, 403, { error: 'غير مصرح' });
  }
  try { return send(res, 200, await tick()); }
  catch (e) { return send(res, 500, { error: 'تعذر الفحص: ' + String((e && e.message) || e).slice(0, 120) }); }
}

function start() {
  if (String(process.env.MONITOR_ENABLED || '') === '0') return { started: false, why: 'MONITOR_ENABLED=0' };
  if (global.__dzMonitor) return { started: false, why: 'already' };
  global.__dzMonitor = true;
  const D = require('../db');
  try { uptime.ensure(D); alerts.ensure(D); incidents.ensure(D); } catch (e) { /* الجداول بتتعمل عند أول استخدام */ }
  const runOnce = () => { tick({ D, probe: { D } }).catch((e) => { try { console.error('[monitor]', e && e.message); } catch (e2) { /* مفيش */ } }); };
  const t = setInterval(runOnce, INTERVAL_MS());
  t.unref();
  setTimeout(runOnce, 20000).unref();   // أول فحص بعد ما السيرفر يستقر
  return { started: true, interval_ms: INTERVAL_MS() };
}

module.exports = { tick, status, tickApi, tickToken, tokenOk: require('./token').tokenOk, readToken: require('./token').readToken, start, INTERVAL_MS, probe, uptime, alerts, incidents };
