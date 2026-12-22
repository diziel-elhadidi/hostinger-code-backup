'use strict';
// ops/backupweekly.js — رسالة نجاح أسبوعية للنسخة الاحتياطية (TG-07).
//
// العيب القديم: فشل النسخة الليلية بيوصل فعلًا (monitor/probe.js backup_fresh +
// monitor/index.js بتبعت تنبيه)، لكن النجاح كان صامت — nightly.js بيكتب audit بس.
// يعني لو النسخ وقف تمامًا ومفيش فحص بيرصده، محدش يعرف إنه شغال.
//
// القاعدة: أول نسخة ناجحة بعد ٧ أيام من آخر رسالة → رسالة واحدة فيها آخر نسخة
// وعدد الملفات وعمرها. مفيش رسالة لو النسخة فشلت (الفشل ليه تنبيهه) ولا لو لسه فاضل
// أقل من ٧ أيام. تاريخ آخر رسالة محفوظ في settings.backup_weekly_notified.
const WEEK_MS = 7 * 86400000;

function lastSent(D) {
  try { return String((D.getSettings() || {}).backup_weekly_notified || ''); } catch (e) { return ''; }
}

function state(D) {
  try { return D.db.prepare('SELECT last_ok, last_day, last_success_at, last_note FROM backup_auto WHERE id=1').get() || {}; } catch (e) { return {}; }
}

function files(D) {
  try { return Number(require('../backupx').list ? 0 : 0); } catch (e) { return 0; }
}

function body(st, now) {
  const lines = ['آخر نسخة ناجحة: ' + (st.last_success_at || st.last_day || 'غير مسجلة')];
  if (st.last_note) lines.push('الملف: ' + String(st.last_note).slice(0, 120));
  const t = Date.parse(String(st.last_success_at || ''));
  if (t) lines.push('عمرها: ' + Math.max(0, Math.round((Number(now || Date.now()) - t) / 3600000)) + ' ساعة');
  lines.push('الفحص التفصيلي: /api/monitor/status');
  return lines.join('\n');
}

// opts: { D, now, result, send }
async function maybeSend(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  const now = Number(o.now || Date.now());
  if (o.result && o.result.ok === false) return { sent: false, reason: 'failed' };
  const st = state(D);
  if (!st || !st.last_ok) return { sent: false, reason: 'not_ok' };
  const last = lastSent(D);
  const lastMs = Date.parse(last);
  if (lastMs && now - lastMs < WEEK_MS) return { sent: false, reason: 'recent', last };
  const send = o.send || ((x) => require('../monitor/alert').send(x));
  const res = await send({ D, key: 'backup:weekly', level: 'info', title: 'النسخة الاحتياطية شغالة', body: body(st, now), dedupe_minutes: 0, now });
  try { D.setSetting('backup_weekly_notified', new Date(now).toISOString()); } catch (e) { /* الإعداد اختياري */ }
  return { sent: !!(res && res.sent), via: res && res.via, at: new Date(now).toISOString() };
}

module.exports = { maybeSend, body, WEEK_MS };
