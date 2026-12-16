'use strict';
// adminwatch.js — مراقبة حساب الطوارئ admin (قرار Main 2026-12-11)
//   ١) كل دخول ناجح بيتسجل في admin_login_log (مين، إمتى، منين، من أي جهاز).
//   ٢) تنبيه فوري على تليجرام لأي دخول ناجح.
//   ٣) حد استخدام: أقصى ADMIN_LOGIN_MAX_HOUR دخول في الساعة (افتراضي ٣).
//   ٤) ADMINWATCH_DRY=1 بيطبع التنبيه ويسجله بدل ما يبعته (للاختبار).
const D = require('./db');
const DRY = () => String(process.env.ADMINWATCH_DRY || '') === '1';
const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
const CHAT = () => process.env.ADMIN_CHAT_ID;
const MAX_PER_HOUR = () => +(process.env.ADMIN_LOGIN_MAX_HOUR || 3);
const WINDOW_MS = 60 * 60 * 1000;
try {
  D.db.exec("CREATE TABLE IF NOT EXISTS admin_login_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, at TEXT, ip TEXT, ua TEXT, did TEXT, seq_in_hour INTEGER, alerted INTEGER DEFAULT 0)");
  D.db.exec("CREATE INDEX IF NOT EXISTS admin_login_at ON admin_login_log(at)");
} catch (e) { /* موجود */ }

function recent(userId) {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  try { return D.db.prepare('SELECT count(*) c FROM admin_login_log WHERE user_id=? AND at>=?').get(userId, since).c; } catch (e) { return 0; }
}
function precheck(u) {
  if (!u || u.role !== 'admin') return { ok: true, count: 0, max: MAX_PER_HOUR() };
  // 2026-12-16: بيئة التيست معزولة خلف بوابة كوكي — حساب admin بتاع الفحص الآلي (test.*) مش بيتقفل بالحد. السجل والتنبيه بيفضلوا. البرود زي ما هو.
  if (/^test\./i.test(String(u.username || ''))) { try { if (D.isTestEnv()) return { ok: true, count: recent(u.id), max: MAX_PER_HOUR(), relaxed: true }; } catch (e) {} }
  const n = recent(u.id);
  return { ok: n < MAX_PER_HOUR(), count: n, max: MAX_PER_HOUR() };
}
async function tgSend(text) {
  if (DRY()) { try { console.log('[adminwatch DRY] ' + text); } catch (e) {} return 'dry'; }
  if (!TOKEN() || !CHAT()) { try { D.audit('system', 'admin_alert_env_missing', 'users', 'admin', {}); } catch (e) {} return 'noenv'; }
  try {
    const r = await fetch(`https://api.telegram.org/bot${TOKEN()}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: CHAT(), text, disable_web_page_preview: true }),
    });
    const j = await r.json().catch(() => null);
    return (j && j.ok) ? 'sent' : 'failed';
  } catch (e) { return 'error'; }
}
// بيتنادى بعد نجاح الدخول
async function onLogin(u, req) {
  if (!u || u.role !== 'admin') return null;
  const ip = String((req && (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress))) || '').split(',')[0].trim().slice(0, 60);
  const ua = String((req && req.headers['user-agent']) || '').slice(0, 160);
  const did = (() => { try { const m = String((req && req.headers.cookie) || '').match(/(?:^|;\s*)did=([^;]+)/); return m ? m[1] : ''; } catch (e) { return ''; } })();
  const at = new Date().toISOString();
  let id = null;
  try { id = D.db.prepare('INSERT INTO admin_login_log (user_id,username,at,ip,ua,did,seq_in_hour) VALUES (?,?,?,?,?,?,?)').run(u.id, u.username, at, ip, ua, did, recent(u.id) + 1).lastInsertRowid; } catch (e) {}
  const n = recent(u.id);
  const over = n > MAX_PER_HOUR();
  const msg = '🚨 دخول على حساب الطوارئ admin\n' +
    'الوقت: ' + at.replace('T', ' ').slice(0, 19) + ' UTC\n' +
    'IP: ' + (ip || '—') + '\n' +
    'الجهاز: ' + (did || '—') + '\n' +
    'عدد الدخول في الساعة: ' + n + (over ? ' ⚠️ تعدّى الحد (' + MAX_PER_HOUR() + ')' : '');
  const st = await tgSend(msg);
  try { D.db.prepare('UPDATE admin_login_log SET alerted=? WHERE id=?').run(st === 'sent' || st === 'dry' ? 1 : 0, id); } catch (e) {}
  try { D.audit(u.username, 'admin_login_watched', 'users', u.username, { ip, did, seq: n, alert: st }); } catch (e) {}
  return { seq: n, over, alert: st, ip, did };
}
module.exports = { precheck, onLogin, recent, MAX_PER_HOUR, DRY };
