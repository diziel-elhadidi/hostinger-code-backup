'use strict';
// monitor/alert.js — تنبيه غرفة التحكم (بند 388).
// كل تنبيه بيتسجل في قاعدة البيانات الأول، وبعدها بيتبعت لتليجرم غرفة التحكم.
// لو الإعداد ناقص أو MONITOR_DRY=1: بيتسجل من غير إرسال (via=dry/noenv) — الصمت مش مسموح،
// والتنبيه المتكرر بنفس المفتاح بيتلمّ في صف واحد (repeats) عشان الغرفة ما تغرقش.
const DEFAULT_DEDUPE_MIN = 60;   // 2026-12-22 (أمر main): مفيش تنبيه جديد قبل ٦٠ دقيقة من آخر تنبيه مفتوح
// 2026-12-22 (بند APPROVALS-HOURLY-NEW-ROW): مفتاح مفتوح مايتقفلش ويتفتح صف جديد كل ساعة.
// الصف المفتوح بيفضل هو هو، والعدّاد بيكبر، وتذكير واحد كل ٢٤ ساعة على نفس الصف.
const DEFAULT_REMIND_MIN = 24 * 60;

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
  const remindMs = Number(o.remind_minutes == null ? DEFAULT_REMIND_MIN : o.remind_minutes) * 60000;
  const at = new Date(now).toISOString();

  const open = D.db.prepare('SELECT * FROM ops_alerts WHERE key=? AND closed_at IS NULL ORDER BY id DESC LIMIT 1').get(key);
  if (open) {
    const age = now - Date.parse(open.last_at || open.at);
    if (age < dedupeMs) {
      D.db.prepare('UPDATE ops_alerts SET repeats=repeats+1, last_at=? WHERE id=?').run(at, open.id);
      return { sent: false, deduped: true, alert_id: open.id, repeats: open.repeats + 1 };
    }
    // 2026-12-22: عدّى وقت التهدئة والمفتاح لسه مفتوح → نفس الصف، مفيش صف جديد.
    const sinceRemind = now - Date.parse(open.reminded_at || open.at);
    if (remindMs > 0 && sinceRemind < remindMs) {
      D.db.prepare('UPDATE ops_alerts SET repeats=repeats+1, last_at=? WHERE id=?').run(at, open.id);
      return { sent: false, deduped: true, still_open: true, alert_id: open.id, repeats: open.repeats + 1 };
    }
    const rtext = '🔁 لسه مفتوح: ' + open.title + (open.body ? '\n' + open.body : '')
      + '\n— مفتوح من ' + String(open.at).replace('T', ' ').slice(0, 19) + ' UTC · تكرار ' + (open.repeats + 1)
      + '\n— ' + at.replace('T', ' ').slice(0, 19) + ' UTC';
    const rres = await deliver(rtext, o);
    D.db.prepare('UPDATE ops_alerts SET repeats=repeats+1, last_at=?, reminded_at=?, sent=CASE WHEN ? THEN 1 ELSE sent END, sent_at=CASE WHEN ? THEN ? ELSE sent_at END WHERE id=?')
      .run(at, at, rres.ok ? 1 : 0, rres.ok ? 1 : 0, at, open.id);
    return { sent: !!rres.ok, reminder: true, alert_id: open.id, via: rres.via, repeats: open.repeats + 1 };
  }

  const title = String(o.title || 'تنبيه نظام').slice(0, 200);
  const body = String(o.body || '').slice(0, 2000);
  const level = String(o.level || 'critical').slice(0, 20);
  const text = (level === 'info' ? '✅ ' : '🚨 ') + title + (body ? '\n' + body : '') + '\n— ' + at.replace('T', ' ').slice(0, 19) + ' UTC';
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
