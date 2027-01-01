'use strict';
// ============================================================================
// clientotp.js — دخول تطبيق العميل بكود الإيميل (بدون كلمة سر).
//   POST /api/auth/otp/send    {email}         → رد عام واحد لكل الحالات
//   POST /api/auth/otp/verify  {email, code}   → جلسة زي الدخول العادي (sid + did)
// القواعد: كود 6 أرقام · صلاحية 5 دقايق · استخدام واحد · 3 إرسالات في الساعة للحساب ·
//         3 محاولات تحقق كل 15 دقيقة · صفر كلمات سر · الرد مايفرقش بين حساب موجود وغير موجود.
// البنية المعاد استخدامها: otp.js (فكرة الكود/الصلاحية/الاستخدام الواحد) · channels.js (نفس قناة
// الإرسال بتاعة الدخول) · devices.js + newSession في server.js (نفس منطق الجلسة) · mail.js (تحقق البريد).
// الحسابات الموظفين (staff) مالهمش مسار هنا: بياخدوا نفس الرد العام، ومفيش كود بيتبعتلهم أصلاً —
// عشان كود الإيميل ما يبقاش باب خلفي يتخطى كلمة سر/تطبيق توثيق حساب إداري.
// ============================================================================
const crypto = require('crypto');
const D = require('./db');
const ML = require('./mail');

const TTL = 5 * 60e3;              // صلاحية الكود
const SEND_MAX = (() => { try { const v = Number((require('./db').getSettings() || {}).otp_send_max); return v > 0 ? v : 3; } catch (e) { return 3; } })();   // OTP-SEND-MAX: افتراضي 3 زي برود — التيست بيرفعها من الإعدادات
const SEND_WINDOW = 60 * 60e3;     // … في الساعة، لكل حساب
const TRY_MAX = 3;                 // أقصى محاولات تحقق
const TRY_WINDOW = 15 * 60e3;      // … كل 15 دقيقة، لكل حساب
const KEEP = 24 * 3600e3;          // تنظيف الصفوف الأقدم من يوم
const NON_STAFF = ['portal', 'driver', 'applicant', 'agent'];   // نفس تصنيف otp.js: العملاء/السواقين/المتقدمين/الوكلاء

D.db.exec('CREATE TABLE IF NOT EXISTS client_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, user_id INTEGER, hash TEXT NOT NULL, salt TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, used_at INTEGER)');
D.db.exec('CREATE INDEX IF NOT EXISTS client_otp_email ON client_otp(email, sent_at)');
D.db.exec('CREATE TABLE IF NOT EXISTS client_otp_sends (email TEXT NOT NULL, ts INTEGER NOT NULL, ip TEXT)');
D.db.exec('CREATE INDEX IF NOT EXISTS client_otp_sends_email ON client_otp_sends(email, ts)');
D.db.exec('CREATE TABLE IF NOT EXISTS client_otp_tries (email TEXT NOT NULL, ts INTEGER NOT NULL)');
D.db.exec('CREATE INDEX IF NOT EXISTS client_otp_tries_email ON client_otp_tries(email, ts)');

const norm = (e) => String(e || '').trim().toLowerCase().slice(0, 120);
const validEmail = (e) => ML.EMAIL_RE.test(String(e || ''));
const hashOf = (email, code, salt) => crypto.createHash('sha256').update(`${salt}|${email}|${code}`).digest('hex');
const staffRole = (role) => !NON_STAFF.includes(String(role || ''));
// قرار محمد عبر main (١ يناير ٢٠٢٧): المالك بيدخل بكود إيميل زي العميل — الموظفين لأ، والرد العام زي ما هو.
const isOwnerAcct = (u) => { try { return !!u && require('./backupx').isOwner(u); } catch (e) { return false; } };
const eligible = (u) => !!u && Number(u.active) === 1 && (!staffRole(u.role) || isOwnerAcct(u));

// الحساب اللي يخص البريد ده: أول حساب نشط وغير موظف. الموظف/الملغي/المش موجود = null (رد عام واحد).
function userFor(email) {
  try {
    const rows = D.db.prepare('SELECT id,username,name,role,active,email,totp_enabled FROM users WHERE lower(trim(email))=?').all(email);
    return rows.find(eligible) || null;
  } catch (e) { return null; }
}
const countIn = (table, email, since) => { try { return D.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE email=? AND ts>?`).get(email, since).n; } catch (e) { return 0; } };
const prune = (ts) => { try { D.db.prepare('DELETE FROM client_otp_sends WHERE ts<?').run(ts - KEEP); D.db.prepare('DELETE FROM client_otp_tries WHERE ts<?').run(ts - KEEP); D.db.prepare('DELETE FROM client_otp WHERE sent_at<?').run(ts - KEEP); } catch (e) { console.error('clientotp prune:', (e && e.message) || e); } };

async function sendCode(u, code) {
  try { const CH = require('./channels'); const c = CH.active(); if (!c || !c.enabled()) return false; if (!c.available(u)) return false; return !!(await c.send(u, code, Math.round(TTL / 60000))); }
  catch (e) { return false; }
}

// إرسال كود. بيرجع دايماً نفس الشكل للنداء اللي فوقه مهما كانت حالة الحساب.
async function request(rawEmail, opts) {
  opts = opts || {};
  const email = norm(rawEmail); const ts = Date.now();
  if (!validEmail(email)) return { ok: false, status: 400, reason: 'bad_email' };
  prune(ts);
  if (countIn('client_otp_sends', email, ts - SEND_WINDOW) >= SEND_MAX) return { ok: false, status: 429, reason: 'send_limit' };
  D.db.prepare('INSERT INTO client_otp_sends(email,ts,ip) VALUES(?,?,?)').run(email, ts, String(opts.ip || '').slice(0, 45));
  const u = userFor(email);
  if (!u) return { ok: true, status: 200, sent: false, reason: 'no_account' };          // مفيش حساب → نفس الرد، ومفيش كود
  const code = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(12).toString('hex');
  D.db.prepare('DELETE FROM client_otp WHERE email=? AND (used_at IS NOT NULL OR expires<?)').run(email, ts);   // كود ساري واحد بس
  D.db.prepare('INSERT INTO client_otp(email,user_id,hash,salt,expires,attempts,sent_at) VALUES(?,?,?,?,?,0,?)').run(email, u.id, hashOf(email, code, salt), salt, ts + TTL, ts);
  let sent = false; try { sent = await sendCode(u, code); } catch (e) { sent = false; }
  const ECHO = !!process.env.DIZIEL_OTP_ECHO_FILE;   // ملف التجربة فقط — برود مابيحددش المتغير ده
  try { if (sent || ECHO) require('./otpecho').append(u.username, code); } catch (e) { }
  try { D.audit(u.username, sent ? 'client_otp_sent' : 'client_otp_send_failed', 'users', u.username, {}); } catch (e) { }
  if (!sent && !ECHO) D.db.prepare('DELETE FROM client_otp WHERE email=? AND hash=?').run(email, hashOf(email, code, salt));   // ما ينفعش يفضل كود ساري مش اتبعت (إلا في وضع ملف التجربة)
  return { ok: true, status: 200, sent: !!sent, reason: sent ? 'sent' : 'send_failed' };
}

// تحقق الكود. النجاح بيرجع {ok:true, user} والنداء اللي فوقه بيعمل الجلسة بنفس كود الدخول العادي.
// الفشل كله (كود غلط/منتهي/مستخدم/حساب مش موجود) بيرجع نفس السبب code_invalid — مفيش تسريب وجود حساب.
function verify(rawEmail, rawCode, opts) {
  opts = opts || {};
  const email = norm(rawEmail); const ts = Date.now();
  if (!validEmail(email)) return { ok: false, status: 400, reason: 'bad_email' };
  prune(ts);
  if (countIn('client_otp_tries', email, ts - TRY_WINDOW) >= TRY_MAX) return { ok: false, status: 429, reason: 'try_limit' };
  const code = String(rawCode == null ? '' : rawCode).replace(/\D/g, '');
  const row = D.db.prepare('SELECT * FROM client_otp WHERE email=? ORDER BY id DESC LIMIT 1').get(email);
  const u = userFor(email);
  const fail = () => { try { D.db.prepare('INSERT INTO client_otp_tries(email,ts) VALUES(?,?)').run(email, ts); } catch (e) { console.error('clientotp try-count:', (e && e.message) || e); } return { ok: false, status: 401, reason: 'code_invalid' }; };
  if (!row || !u) return fail();
  if (row.used_at || ts > row.expires) return fail();
  const a = Buffer.from(hashOf(email, code, row.salt)); const b = Buffer.from(row.hash);
  if (code.length !== 6 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    try { D.db.prepare('UPDATE client_otp SET attempts=attempts+1 WHERE id=?').run(row.id); } catch (e) { console.error('clientotp attempts:', (e && e.message) || e); }
    return fail();
  }
  D.db.prepare('UPDATE client_otp SET used_at=? WHERE id=?').run(ts, row.id);      // استخدام واحد
  D.db.prepare('DELETE FROM client_otp WHERE email=? AND id<>?').run(email, row.id); // أي كود قديم بيتلغي
  D.db.prepare('DELETE FROM client_otp_tries WHERE email=?').run(email);            // نجاح = تصفير العدّاد
  return { ok: true, status: 200, user: u };
}

module.exports = { request, verify, userFor, eligible, staffRole, norm, validEmail, TTL, SEND_MAX, SEND_WINDOW, TRY_MAX, TRY_WINDOW };
