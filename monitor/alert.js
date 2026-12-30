'use strict';
// monitor/alert.js — تنبيه غرفة التحكم (بند 388).
// كل تنبيه بيتسجل في قاعدة البيانات الأول، وبعدها بيتبعت لتليجرم غرفة التحكم.
// لو الإعداد ناقص أو MONITOR_DRY=1: بيتسجل من غير إرسال (via=dry/noenv) — الصمت مش مسموح،
// والتنبيه المتكرر بنفس المفتاح بيتلمّ في صف واحد (repeats) عشان الغرفة ما تغرقش.
const DEFAULT_DEDUPE_MIN = 60;   // 2026-12-22 (أمر main): مفيش تنبيه جديد قبل ٦٠ دقيقة من آخر تنبيه مفتوح
// 2026-12-22 (بند APPROVALS-HOURLY-NEW-ROW): مفتاح مفتوح مايتقفلش ويتفتح صف جديد كل ساعة.
// الصف المفتوح بيفضل هو هو، والعدّاد بيكبر، وتذكير واحد كل ٢٤ ساعة على نفس الصف.
const DEFAULT_REMIND_MIN = 60;   // قرار محمد ٢٥ ديسمبر: التذكير كل ساعة (ALERT-THROTTLE-HOURLY) — والرقم بيتغلب من الإعدادات
// فترة التذكير من الإعدادات (alert_remind_minutes) — تتعدل من غير نشر لو طلعت مزعجة
function remindMinutes() {
  try { const v = Number((require('../db').getSettings() || {}).alert_remind_minutes); if (Number.isFinite(v) && v > 0) return v; } catch (e) {}
  return DEFAULT_REMIND_MIN;
}

function ensure(D) {
  D.db.exec(`CREATE TABLE IF NOT EXISTS ops_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    key TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'critical',
    title TEXT NOT NULL,
    body TEXT,
    sent INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT,
    via TEXT,
    repeats INTEGER NOT NULL DEFAULT 0,
    last_at TEXT,
    closed_at TEXT
  )`);
  try { D.db.exec('ALTER TABLE ops_alerts ADD COLUMN reminded_at TEXT'); } catch (e) { /* العمود موجود */ }
  D.db.exec('CREATE INDEX IF NOT EXISTS ops_alerts_key ON ops_alerts(key, closed_at)');
}

const tg = require('./tg');

function envOf(o) { return (o && o.env) || process.env; }

function target(env) { return tg.target(env); }

async function deliver(text, o) { return tg.send(text, o); }

// opts: { key, level, title, body, dedupe_minutes, remind_minutes, now, env, fetch, D }
async function send(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  ensure(D);
  const now = Number(o.now || Date.now());
  const key = String(o.key || 'general').slice(0, 120);
  const dedupeMs = Number(o.dedupe_minutes == null ? DEFAULT_DEDUPE_MIN : o.dedupe_minutes) * 60000;
  const remindMs = Number(o.remind_minutes == null ? remindMinutes() : o.remind_minutes) * 60000;
  const at = new Date(now).toISOString();

  const title0 = String(o.title || 'تنبيه نظام').slice(0, 200);
  const body0 = String(o.body || '').slice(0, 2000);
  const level0 = String(o.level || 'critical').slice(0, 20);
  const text0 = (level0 === 'info' ? '✅ ' : '🚨 ') + title0 + (body0 ? '\n' + body0 : '') + '\n— ' + at.replace('T', ' ').slice(0, 19) + ' UTC';

  const open = D.db.prepare('SELECT * FROM ops_alerts WHERE key=? AND closed_at IS NULL ORDER BY id DESC LIMIT 1').get(key);
  if (open) {
    const age = now - Date.parse(open.last_at || open.at);
    if (age < dedupeMs) {
      D.db.prepare('UPDATE ops_alerts SET repeats=repeats+1, last_at=? WHERE id=?').run(at, open.id);
      return { sent: false, deduped: true, alert_id: open.id, repeats: open.repeats + 1 };
    }
    // ALERT-THROTTLE-HOURLY (٢٥ ديسمبر): التنبيه لسه مفتوح — التذكير بيروح على **نفس الصف**
    // (repeats + last_at) بدل ما نقفله ونفتح صف جديد كل ساعة، عشان الصف يمثل المشكلة الواحدة مش كل ساعة عدّت.
    const rres = await deliver(text0, o);
    D.db.prepare('UPDATE ops_alerts SET repeats=repeats+1, last_at=?, sent=?, sent_at=?, title=?, body=? WHERE id=?')
      .run(at, rres.ok ? 1 : (open.sent || 0), rres.ok ? at : (open.sent_at || null), title0, body0, open.id);
    try { D.audit('النظام', rres.ok ? 'monitor_alert_reminded' : 'monitor_alert_remind_failed', 'settings', key, { level: level0, via: rres.via, repeats: (open.repeats || 0) + 1 }); } catch (e) { /* التدقيق اختياري */ }
    return { sent: !!rres.ok, reminder: true, alert_id: open.id, repeats: (open.repeats || 0) + 1, via: rres.via };
  }

  const title = title0, body = body0, level = level0, text = text0;
  const res = await deliver(text, o);
  const info = D.db.prepare('INSERT INTO ops_alerts(at, key, level, title, body, sent, sent_at, via, repeats, last_at) VALUES(?,?,?,?,?,?,?,?,0,?)')
    .run(at, key, level, title, body, res.ok ? 1 : 0, res.ok ? at : null, res.via, at);
  try { D.audit('النظام', res.ok ? 'monitor_alert_sent' : 'monitor_alert_recorded', 'settings', key, { level, via: res.via, title }); } catch (e) { /* التدقيق اختياري */ }
  return { sent: !!res.ok, via: res.via, alert_id: Number(info.lastInsertRowid), title };
}

function close(D, key, now) {
  ensure(D);
  const at = new Date(Number(now || Date.now())).toISOString();
  const r = D.db.prepare('UPDATE ops_alerts SET closed_at=? WHERE key=? AND closed_at IS NULL').run(at, String(key));
  return { closed: r.changes };
}

function openAlerts(D) {
  ensure(D);
  return D.db.prepare('SELECT id, at, key, level, title, repeats, last_at, via FROM ops_alerts WHERE closed_at IS NULL ORDER BY id DESC LIMIT 50').all();
}

function recent(D, limit) {
  ensure(D);
  return D.db.prepare('SELECT id, at, key, level, title, sent, via, repeats, closed_at FROM ops_alerts ORDER BY id DESC LIMIT ?').all(Number(limit || 20));
}

module.exports = { ensure, send, close, openAlerts, recent, DEFAULT_DEDUPE_MIN, DEFAULT_REMIND_MIN };
