'use strict';
// بند 481 (2026-12-17، قرار محمد عبر main): قفل الزوج (حساب + IP) — مش الحساب.
// تصحيح main 15:28: الزوج اللي سبق له دخول ناجح مايتقفلش أبدًا (عشان ما نقصّش رجل عن نفسه من شبكته)؛
// بيتسجل عليه إنذار بس. القفل 6 ساعات يقع على الأزواج اللي عمرها ما دخلت بنجاح.
//
// تصحيح main 16:16Z: الزوج لوحده مش كفاية — اللي بيجرّب من IPs متغيرة كل مرة بيعدّي.
// فاتضاف قفل على مستوى الحساب نفسه: 10 محاولات فاشلة على نفس اسم المستخدم في 15 دقيقة
// = قفل كلمة السر للحساب ده 15 دقيقة، بغض النظر عن الـIP. القفل بيتسجل في التدقيق
// وبيرجّع alert للنداء اللي فوقه. القفل ده **مايمسّش** الجلسات الشغالة ولا الأجهزة المعتمدة —
// بيمنع تحقّق كلمة السر بس، ومدة قصيرة عشان ما يبقاش وسيلة تعطيل.
const MAX_FAILS = 10;            // عدد المحاولات الفاشلة داخل النافذة (للزوج)
const WINDOW_MS = 24 * 3600e3;   // نافذة العد للزوج
const LOCK_MS = 6 * 3600e3;      // مدة قفل الزوج

const ACC_MAX = 10;              // عدد المحاولات الفاشلة على الحساب نفسه
const ACC_WINDOW_MS = 15 * 60e3; // نافذة 15 دقيقة
const ACC_LOCK_MS = 15 * 60e3;   // قفل 15 دقيقة

// تصحيح main 17:03Z: عدّاد 15 دقيقة ما بيمسكش البطيء (محاولة كل 30 دقيقة بتصفّر النافذة).
// قاعدة تانية منفصلة: 20 فشل على نفس الحساب في 24 ساعة = تنبيه + قفل 15 دقيقة، برضه من غير مساس بالجلسات.
const ACC24_MAX = 20;
const ACC24_WINDOW_MS = 24 * 3600e3;
const ACC24_LOCK_MS = 15 * 60e3;

function ensure(D) {
  D.db.exec("CREATE TABLE IF NOT EXISTS login_fails (ip TEXT NOT NULL, user TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, ever_ok INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(ip, user))");
  try { D.db.exec('ALTER TABLE login_fails ADD COLUMN ever_ok INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  D.db.exec("CREATE TABLE IF NOT EXISTS login_acct (user TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, last_ip TEXT, ips INTEGER NOT NULL DEFAULT 0)");
  try { D.db.exec('ALTER TABLE login_acct ADD COLUMN ips INTEGER NOT NULL DEFAULT 0'); } catch (e) {}
  D.db.exec("CREATE TABLE IF NOT EXISTS login_acct24 (user TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, last_ip TEXT, ips INTEGER NOT NULL DEFAULT 0)");
}
function nowMs() { return Date.now(); }
function norm(ip, user) { return [String(ip || '').trim().slice(0, 45), String(user || '').trim().toLowerCase().slice(0, 60)]; }
function ukey(user) { return String(user || '').trim().toLowerCase().slice(0, 60); }

// ===== قفل الزوج (حساب + IP) — زي ما هو =====
function lockedFor(D, ip, user, t) {
  ensure(D);
  const k = norm(ip, user), ts = t || nowMs();
  const r = D.db.prepare('SELECT locked_until FROM login_fails WHERE ip=? AND user=?').get(k[0], k[1]);
  if (!r || !r.locked_until) return 0;
  const left = r.locked_until - ts;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

function noteFail(D, ip, user, t) {
  ensure(D);
  const k = norm(ip, user), ts = t || nowMs();
  const r = D.db.prepare('SELECT fails, first_at, locked_until, ever_ok FROM login_fails WHERE ip=? AND user=?').get(k[0], k[1]);
  if (!r) {
    D.db.prepare('INSERT INTO login_fails(ip,user,fails,first_at,last_at,locked_until,ever_ok) VALUES(?,?,1,?,?,NULL,0)').run(k[0], k[1], ts, ts);
    return { fails: 1, locked_until: null, alert: false, ever_ok: 0 };
  }
  const expired = ts - r.first_at > WINDOW_MS;
  const fails = expired ? 1 : (r.fails + 1);
  const first = expired ? ts : r.first_at;
  const everOk = Number(r.ever_ok) === 1;
  let lock = r.locked_until && r.locked_until > ts ? r.locked_until : null;
  let alert = false;
  if (fails >= MAX_FAILS) {
    if (everOk) alert = true;                       // زوج سبق له نجاح: إنذار بس، مفيش قفل
    else if (!lock) lock = ts + LOCK_MS;            // زوج عمره ما نجح: قفل 6 ساعات
  }
  D.db.prepare('UPDATE login_fails SET fails=?, first_at=?, last_at=?, locked_until=?, ever_ok=? WHERE ip=? AND user=?').run(fails, first, ts, lock, everOk ? 1 : 0, k[0], k[1]);
  return { fails, locked_until: lock, alert, ever_ok: everOk ? 1 : 0 };
}

function reset(D, ip, user, t) {
  ensure(D);
  const k = norm(ip, user), ts = t || nowMs();
  D.db.prepare('INSERT INTO login_fails(ip,user,fails,first_at,last_at,locked_until,ever_ok) VALUES(?,?,0,?,?,NULL,1) ON CONFLICT(ip,user) DO UPDATE SET fails=0, last_at=excluded.last_at, locked_until=NULL, ever_ok=1').run(k[0], k[1], ts, ts);
  return true;
}

// ===== قفل الحساب نفسه (بغض النظر عن الـIP) =====
// بيرجّع عدد الثواني الباقية، أو 0 لو مفتوح
function accountLockedFor(D, user, t) {
  ensure(D);
  const ts = t || nowMs();
  const r = D.db.prepare('SELECT locked_until FROM login_acct WHERE user=?').get(ukey(user));
  if (!r || !r.locked_until) return 0;
  const left = r.locked_until - ts;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

// بيسجّل محاولة فاشلة على الحساب. بيرجّع { fails, locked_until, alert, ips, seconds }
function noteFailAccount(D, user, ip, t) {
  ensure(D);
  const u = ukey(user), ts = t || nowMs();
  const r = D.db.prepare('SELECT fails, first_at, last_at, locked_until, last_ip, ips FROM login_acct WHERE user=?').get(u);
  if (!r) {
    D.db.prepare('INSERT INTO login_acct(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,1,?,?,NULL,?,1)').run(u, ts, ts, String(ip || '').slice(0, 45));
    D.db.prepare('INSERT INTO login_acct24(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,1,?,?,NULL,?,1)').run(u, ts, ts, String(ip || '').slice(0, 45));
    return { fails: 1, locked_until: null, alert: false, alert24: false, rule: null, fails24: 1, ips: 1, ips24: 1, seconds: 0 };
  }
  const expired = ts - r.first_at > ACC_WINDOW_MS;
  const fails = expired ? 1 : (Number(r.fails) + 1);
  const first = expired ? ts : r.first_at;
  const newIp = String(ip || '').slice(0, 45) !== String(r.last_ip || '') ? 1 : 0;
  const ips = expired ? 1 : (Number(r.ips || 0) + newIp);
  let lock = r.locked_until && r.locked_until > ts ? r.locked_until : null;
  let alert = false, rule = null;
  if (fails >= ACC_MAX && !lock) { lock = ts + ACC_LOCK_MS; alert = true; rule = '15m'; }
  D.db.prepare('UPDATE login_acct SET fails=?, first_at=?, last_at=?, locked_until=?, last_ip=?, ips=? WHERE user=?').run(fails, first, ts, lock, String(ip || '').slice(0, 45), ips, u);
  const r24 = D.db.prepare('SELECT fails, first_at, locked_until, last_ip, ips FROM login_acct24 WHERE user=?').get(u);
  let f24 = 1, first24 = ts, ips24 = 1, lock24 = null;
  if (r24) {
    const exp24 = ts - r24.first_at > ACC24_WINDOW_MS;
    f24 = exp24 ? 1 : (Number(r24.fails) + 1);
    first24 = exp24 ? ts : r24.first_at;
    const newIp24 = String(ip || '').slice(0, 45) !== String(r24.last_ip || '') ? 1 : 0;
    ips24 = exp24 ? 1 : (Number(r24.ips || 0) + newIp24);
    lock24 = r24.locked_until && r24.locked_until > ts ? r24.locked_until : null;
  }
  let alert24 = false;
  if (f24 >= ACC24_MAX && !lock24) { lock24 = ts + ACC24_LOCK_MS; alert24 = true; }
  D.db.prepare('INSERT INTO login_acct24(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user) DO UPDATE SET fails=excluded.fails, first_at=excluded.first_at, last_at=excluded.last_at, locked_until=excluded.locked_until, last_ip=excluded.last_ip, ips=excluded.ips').run(u, f24, first24, ts, lock24, String(ip || '').slice(0, 45), ips24);
  const finalLock = Math.max(lock || 0, lock24 || 0) || null;
  return { fails, locked_until: finalLock, alert: alert || alert24, alert24, rule: rule || (alert24 ? '24h' : null), fails24: f24, ips, ips24, seconds: finalLock && finalLock > ts ? Math.ceil((finalLock - ts) / 1000) : 0 };
}

function accountLocked24For(D, user, t) {
  ensure(D);
  const ts = t || nowMs();
  const r = D.db.prepare('SELECT locked_until FROM login_acct24 WHERE user=?').get(ukey(user));
  if (!r || !r.locked_until) return 0;
  const left = r.locked_until - ts;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

// دخول ناجح بكلمة السر = صفّر عدّاد الحساب (ومسح القفل لو موجود)
function resetAccount(D, user, t) {
  ensure(D);
  const ts = t || nowMs();
  D.db.prepare('INSERT INTO login_acct(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,0,?,?,NULL,NULL,0) ON CONFLICT(user) DO UPDATE SET fails=0, last_at=excluded.last_at, locked_until=NULL, ips=0').run(ukey(user), ts, ts);
  try { D.db.prepare('UPDATE login_acct24 SET fails=0, locked_until=NULL, ips=0 WHERE user=?').run(ukey(user)); } catch (e) {}
  return true;
}

// القرار الموحّد لمسار كلمة السر بس.
// opts.approvedDevice = true → الجهاز معتمد، فقفل الحساب مايمنعوش (ومفيش أي مساس بالجلسة).
function passwordBlocked(D, user, ip, opts) {
  opts = opts || {};
  if (opts.approvedDevice) return { blocked: false, reason: 'approved_device', seconds: 0 };
  const t = opts.t || nowMs();          // t للاختبارات بس؛ في التشغيل بيبقى الوقت الحالي
  const a = accountLockedFor(D, user, t);
  if (a > 0) return { blocked: true, reason: 'account_lock', seconds: a };
  const a24 = accountLocked24For(D, user, t);
  if (a24 > 0) return { blocked: true, reason: 'account_lock_24h', seconds: a24 };
  const p = lockedFor(D, ip, user, t);
  if (p > 0) return { blocked: true, reason: 'pair_lock', seconds: p };
  return { blocked: false, reason: null, seconds: 0 };
}

// بيسجّل القفل في التدقيق (وبيرجّع سطر التنبيه للنداء اللي فوقه)
function auditLock(D, user, ip, r, req) {
  try {
    const detail = { fails: r.fails, fails24: r.fails24, rule: r.rule || '15m', ips: r.ips, ips24: r.ips24, seconds: r.seconds, window_s: Math.round(ACC_WINDOW_MS / 1000), ip: String(ip || '').slice(0, 45), ua: String((req && req.headers && req.headers['user-agent']) || '').slice(0, 200), path: '/api/login' };
    D.audit(String(user || '-').slice(0, 60), r.rule === '24h' ? 'login_lock_account_24h' : 'login_lock_account', 'users', String(user || '').slice(0, 60), detail);
    return 'ALERT_ACCOUNT_LOCK user=' + ukey(user) + ' rule=' + (r.rule || '15m') + ' fails=' + r.fails + ' fails24=' + (r.fails24 || 0) + ' ips=' + r.ips + ' seconds=' + r.seconds;
  } catch (e) { return 'ALERT_ACCOUNT_LOCK user=' + ukey(user) + ' audit_failed'; }
}

function prune(D, t) {
  ensure(D);
  const ts = t || nowMs();
  const a = D.db.prepare('DELETE FROM login_fails WHERE last_at < ? AND (locked_until IS NULL OR locked_until < ?) AND ever_ok=0').run(ts - 7 * 24 * 3600e3, ts).changes;
  const b = D.db.prepare('DELETE FROM login_acct WHERE last_at < ? AND (locked_until IS NULL OR locked_until < ?)').run(ts - 7 * 24 * 3600e3, ts).changes;
  const c2 = D.db.prepare('DELETE FROM login_acct24 WHERE last_at < ? AND (locked_until IS NULL OR locked_until < ?)').run(ts - 7 * 24 * 3600e3, ts).changes;
  return a + b + c2;
}

module.exports = {
  lockedFor, noteFail, reset, prune, ensure,
  accountLockedFor, accountLocked24For, noteFailAccount, resetAccount, passwordBlocked, auditLock,
  MAX_FAILS, WINDOW_MS, LOCK_MS, ACC_MAX, ACC_WINDOW_MS, ACC_LOCK_MS, ACC24_MAX, ACC24_WINDOW_MS, ACC24_LOCK_MS,
};
