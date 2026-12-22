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

const INTERVAL_MS = () => {
  const n = Number(process.env.MONITOR_INTERVAL_MS || 60000);
  return n >= 15000 ? n : 60000;   // أقل من ١٥ ثانية = حِمل على السيرفر بلا فايدة
};

function tokenFile(D) { return path.join(D.DATA_DIR, 'monitor-tick.token'); }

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
async function tick(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  // 2026-12-22: العنوان العام لازم يوصل للفحص — من غيره الفحص الخارجي «مش متاح» (مش فاشل).
  const p = await probe.run(Object.assign({ dir: (D && D.DATA_DIR) || null, baseUrl: process.env.PUBLIC_URL || process.env.DZ_PUBLIC_URL || '' }, o.probe || {}));
  uptime.record(D, { at: p.at, ok: p.ok, failed: p.failed, ms: p.duration_ms });
  const out = { at: p.at, ok: p.ok, failed: p.failed, checks: p.checks.length, incident: null, alert: null, resolved: 0 };

  if (!p.ok) {
    const labels = p.failed.map((id) => probe.LABELS[id] || id).join(' · ');
    out.incident = incidents.open(D, { title: 'عطل: ' + labels, failed: p.failed, at: p.at, severity: p.failed.includes('http_api_guard') ? 'security' : 'critical' });
    out.alert = await alerts.send(Object.assign({
      D,
      key: 'monitor:' + p.failed.slice().sort().join('+'),
      level: out.incident.severity,
      title: 'عطل في النظام: ' + labels,
      body: failureBody(p),
    }, o.alert || {}));
    return out;
  }

  // رجع سليم: اقفل الحوادث المفتوحة والتنبيهات المفتوحة
  const stillOpen = incidents.list(D, 'open').concat(incidents.list(D, 'ack'), incidents.list(D, 'repair'));
  for (const it of stillOpen) { incidents.resolve(D, it.id, 'auto', p.at, 'الفحص رجع سليم — إغلاق تلقائي'); out.resolved++; }
  if (stillOpen.length) {
    alerts.ensure(D);
    D.db.prepare("UPDATE ops_alerts SET closed_at=? WHERE closed_at IS NULL AND key LIKE 'monitor:%'").run(p.at);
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
  }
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

module.exports = { tick, status, tickApi, tickToken, start, INTERVAL_MS, probe, uptime, alerts, incidents };
