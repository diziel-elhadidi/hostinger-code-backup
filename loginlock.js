'use strict';
const crypto = require('node:crypto');
// بند 481 (2026-12-17، قرار محمد عبر main): قفل الزوج (حساب + IP) — مش الحساب.
// تصحيح main 15:28: الزوج اللي سبق له دخول ناجح مايتقفلش أبدًا (عشان ما نقصّش رجل عن نفسه من شبكته)؛
// بيتسجل عليه إنذار بس. القفل 6 ساعات يقع على الأزواج اللي عمرها ما دخلت بنجاح.
//
// تصحيح main 16:16Z: الزوج لوحده مش كفاية — اللي بيجرّب من IPs متغيرة كل مرة بيعدّي.
// فاتضاف قفل على مستوى الحساب نفسه: 10 محاولات فاشلة على نفس اسم المستخدم في 15 دقيقة
// = قفل كلمة السر للحساب ده 15 دقيقة، بغض النظر عن الـIP. القفل بيتسجل في التدقيق
// وبيرجّع alert للنداء اللي فوقه. القفل ده **مايمسّش** الجلسات الشغالة ولا الأجهزة المعتمدة —
// بيمنع تحقّق كلمة السر بس، ومدة قصيرة عشان ما يبقاش وسيلة تعطيل.
const MAX_FAILS = 5;             // 2026-12-18 (main): 5 محاولات على الزوج = قفل            // عدد المحاولات الفاشلة داخل النافذة (للزوج)
const WINDOW_MS = 24 * 3600e3;   // نافذة العد للزوج
const LOCK_MS = 6 * 3600e3;      // مدة قفل الزوج

const ACC_MAX = 5;               // 2026-12-18 (main): 5 فشل على الحساب = قفل 15 دقيقة
const ACC_WINDOW_MS = 15 * 60e3; // نافذة 15 دقيقة
const ACC_LOCK_MS = 15 * 60e3;   // قفل 15 دقيقة

function ensure(D) {
  D.db.exec("CREATE TABLE IF NOT EXISTS login_fails (ip TEXT NOT NULL, user TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, ever_ok INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(ip, user))");
  try { D.db.exec('ALTER TABLE login_fails ADD COLUMN ever_ok INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* العمود موجود بالفعل - ترحيل متكرر */ }
  D.db.exec("CREATE TABLE IF NOT EXISTS login_acct (user TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, first_at INTEGER NOT NULL, last_at INTEGER NOT NULL, locked_until INTEGER, last_ip TEXT, ips INTEGER NOT NULL DEFAULT 0)");
  try { D.db.exec('ALTER TABLE login_acct ADD COLUMN ips INTEGER NOT NULL DEFAULT 0'); } catch (e) { /* العمود موجود بالفعل - ترحيل متكرر */ }
}

// 2026-12-18 (بند 476، تصحيح main): المالك مستثنى من القفل نهائيًا — يسجّل ويعدّي.
// وحساب الخدمة (svc-*) مالوش قفل — بيفشل كل نص ساعة بطبيعته، والقفل عليه بيقفل محمد معاه.
const SERVICE_METHODS = ['service_token', 'agent_token'];
const OWNER_IDS = String(process.env.DZ_OWNER_IDS || '3').split(',').map(x => x.trim()).filter(Boolean);
function policyFor(D, akey, method) {
  const a = String(akey || '');
  let u = null;
  if (/^u\d+$/.test(a)) { try { u = D.db.prepare('SELECT id, username, is_super FROM users WHERE id=?').get(Number(a.slice(1))); } catch (e) { } }
  const id = u ? Number(u.id) : null;
  const uname = u ? String(u.username || '').toLowerCase() : '';
  const owner = (id != null && OWNER_IDS.indexOf(String(id)) >= 0) || !!(u && Number(u.is_super) === 1);
  const _m = String(method || '').toLowerCase();
  const service = SERVICE_METHODS.indexOf(_m) >= 0;
  return { owner: owner, service: service, id: id, uname: uname };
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
    return { fails: 1, locked_until: null, alert: false, ips: 1, seconds: 0 };
  }
  const expired = ts - r.first_at > ACC_WINDOW_MS;
  const fails = expired ? 1 : (Number(r.fails) + 1);
  const first = expired ? ts : r.first_at;
  const newIp = String(ip || '').slice(0, 45) !== String(r.last_ip || '') ? 1 : 0;
  const ips = expired ? 1 : (Number(r.ips || 0) + newIp);
  let lock = r.locked_until && r.locked_until > ts ? r.locked_until : null;
  let alert = false;
  const _pol = policyFor(D, user);
  if (fails >= ACC_MAX && _pol.owner) { alert = true; }              // المالك: إنذار مسجّل، مفيش قفل
  else if (fails >= ACC_MAX && _pol.service) { alert = false; }      // حساب خدمة: بيتسجل في التدقيق العادي بس
  else if (fails >= ACC_MAX && !lock) { lock = ts + ACC_LOCK_MS; alert = true; }
  D.db.prepare('UPDATE login_acct SET fails=?, first_at=?, last_at=?, locked_until=?, last_ip=?, ips=? WHERE user=?').run(fails, first, ts, lock, String(ip || '').slice(0, 45), ips, u);
  return { fails, locked_until: lock, alert, ips, seconds: lock && lock > ts ? Math.ceil((lock - ts) / 1000) : 0 };
}

// دخول ناجح بكلمة السر = صفّر عدّاد الحساب (ومسح القفل لو موجود)
function resetAccount(D, user, t) {
  ensure(D);
  const ts = t || nowMs();
  D.db.prepare('INSERT INTO login_acct(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,0,?,?,NULL,NULL,0) ON CONFLICT(user) DO UPDATE SET fails=0, last_at=excluded.last_at, locked_until=NULL, ips=0').run(ukey(user), ts, ts);
  return true;
}

// القرار الموحّد لمسار كلمة السر بس.
// opts.approvedDevice = true → الجهاز معتمد، فقفل الحساب مايمنعوش (ومفيش أي مساس بالجلسة).
function passwordBlocked(D, user, ip, opts) {
  opts = opts || {};
  if (opts.approvedDevice) return { blocked: false, reason: 'approved_device', seconds: 0 };
  const pol = policyFor(D, user, opts && opts.method);
  if (pol.owner) return { blocked: false, reason: 'owner_exempt', seconds: 0 };
  if (pol.service) return { blocked: false, reason: 'service_exempt', seconds: 0 };
  const a = accountLockedFor(D, user);
  if (a > 0) return { blocked: true, reason: 'account_lock', seconds: a };
  const p = lockedFor(D, ip, user);
  if (p > 0) return { blocked: true, reason: 'pair_lock', seconds: p };
  return { blocked: false, reason: null, seconds: 0 };
}

// بيسجّل القفل في التدقيق (وبيرجّع سطر التنبيه للنداء اللي فوقه)
function auditLock(D, user, ip, r, req) {
  try {
    const detail = { fails: r.fails, ips: r.ips, seconds: r.seconds, window_s: Math.round(ACC_WINDOW_MS / 1000), ip: String(ip || '').slice(0, 45), ua: String((req && req.headers && req.headers['user-agent']) || '').slice(0, 200), path: '/api/login' };
    D.audit(String(user || '-').slice(0, 60), 'login_lock_account', 'users', String(user || '').slice(0, 60), detail);
    return 'ALERT_ACCOUNT_LOCK user=' + ukey(user) + ' fails=' + r.fails + ' ips=' + r.ips + ' seconds=' + r.seconds;
  } catch (e) { return 'ALERT_ACCOUNT_LOCK user=' + ukey(user) + ' audit_failed'; }
}

function prune(D, t) {
  ensure(D);
  const ts = t || nowMs();
  const a = D.db.prepare('DELETE FROM login_fails WHERE last_at < ? AND (locked_until IS NULL OR locked_until < ?) AND ever_ok=0').run(ts - 7 * 24 * 3600e3, ts).changes;
  const b = D.db.prepare('DELETE FROM login_acct WHERE last_at < ? AND (locked_until IS NULL OR locked_until < ?)').run(ts - 7 * 24 * 3600e3, ts).changes;
  return a + b;
}


// ===== 2026-12-18 (main 05:50Z + 05:51Z): عدّاد فشل يومي، والقفل على بصمة العميل =====
// أ) 50 فشل لنفس (حساب + بصمة عميل) في 24 ساعة = قفل 15 دقيقة للبصمة دي بس
// ب) 200 فشل على الحساب من أي مصدر = قفل 15 دقيقة للحساب كله
// ج) 20 فشل على الحساب = تنبيه واحد للمالك في اليوم
// العدّ من جدول audit — مفيش جدول جديد ومفيش تغيير سكيما.
const DAY_MS = 24 * 3600e3;
const DAY_ALERT = 20;
const DAY_FP_LOCK = 50;
const DAY_ACC_LOCK = 200;
const DAY_LOCK_MS = 15 * 60e3;

function netOf(ip) {
  const s = String(ip || '').trim();
  if (s.indexOf(':') >= 0) return s.split(':').slice(0, 4).join(':').toLowerCase();   // IPv6 /64
  const p = s.split('.');
  return p.length === 4 ? p.slice(0, 3).join('.') : s.toLowerCase();                  // IPv4 /24
}
function fpOf(ua, ip) {
  return crypto.createHash('sha1').update(String(ua || '').toLowerCase().slice(0, 200) + '|' + netOf(ip)).digest('hex').slice(0, 16);
}
function dayFails(D, user, t) {
  const u = String(user || '').trim().toLowerCase().slice(0, 60);
  if (!u) return { total: 0, byFp: {} };
  const from = new Date(t - DAY_MS).toISOString().slice(0, 19) + 'Z';
  let rows = [];
  try { rows = D.db.prepare("SELECT ip, json_extract(detail,'$.ua') ua FROM audit WHERE action='login_fail' AND lower(code)=? AND at>=?").all(u, from); } catch (e) { return { total: 0, byFp: {} }; }
  const byFp = {};
  for (const r of rows) { const f = fpOf(r.ua, r.ip); byFp[f] = (byFp[f] || 0) + 1; }
  return { total: rows.length, byFp: byFp };
}
function fpBlocked(D, user, ip, ua, t) {
  const u = String(user || '').trim().toLowerCase().slice(0, 60);
  try {
    const r = D.db.prepare('SELECT locked_until FROM login_acct WHERE user=?').get(u + '|fp:' + fpOf(ua, ip));
    if (r && Number(r.locked_until || 0) > t) return { blocked: true, reason: 'day_fp', seconds: Math.ceil((Number(r.locked_until) - t) / 1000) };
  } catch (e) {}
  return { blocked: false };
}
function noteFailDay(D, user, ip, ua, t) {
  const d = dayFails(D, user, t), fp = fpOf(ua, ip);
  const out = { total: d.total, fp: d.byFp[fp] || 0, sources: Object.keys(d.byFp).length, locked: '', alerted: false };
  const u = String(user || '').trim().toLowerCase().slice(0, 60);
  const put = (k, n) => { try { D.db.prepare('INSERT INTO login_acct(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,?,?,?,?,?,1) ON CONFLICT(user) DO UPDATE SET locked_until=excluded.locked_until, last_at=excluded.last_at').run(k, n, t, t, t + DAY_LOCK_MS, String(ip || '').slice(0, 45)); } catch (e) { try { console.error('loginlock:put', String((e && e.message) || e).slice(0, 120)); } catch (_) {} } };
  if (out.fp >= DAY_FP_LOCK) { put(u + '|fp:' + fp, out.fp); try { D.audit('system', 'login_fail_fp_lock', 'users', u, { fp: fp, fails: out.fp, seconds: 900, ip: String(ip || '').slice(0, 45) }); } catch (e) {} out.locked = 'fingerprint'; }
  if (d.total >= DAY_ACC_LOCK) { put(u, d.total); try { D.audit('system', 'login_fail_acc_lock', 'users', u, { fails: d.total, seconds: 900, sources: out.sources }); } catch (e) {} out.locked = out.locked || 'account'; }
  if (d.total >= DAY_ALERT) {
    const key = u + ':' + new Date(t).toISOString().slice(0, 10);
    let seen = false;
    try { seen = !!D.db.prepare("SELECT 1 FROM audit WHERE action='login_fail_day_alert' AND code=? LIMIT 1").get(key); } catch (e) {}
    if (!seen) { try { D.audit('system', 'login_fail_day_alert', 'users', key, { fails: d.total, sources: out.sources }); } catch (e) {} out.alerted = true; }
  }
  return out;
}

module.exports = {
  lockedFor, noteFail, reset, prune, ensure,
  accountLockedFor, noteFailAccount, resetAccount, passwordBlocked, auditLock,
  fpBlocked, noteFailDay, fpOf, netOf, dayFails,
  MAX_FAILS, WINDOW_MS, LOCK_MS, ACC_MAX, ACC_WINDOW_MS, ACC_LOCK_MS, policyFor, OWNER_IDS,
};
