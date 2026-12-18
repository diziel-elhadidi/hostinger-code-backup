'use strict';
// التحقق بالإيميل (قرار محمد 2026-12-07 عبر Main):
//   1) كود تحقق على الإيميل عند التسجيل — مفيش جلسة قبل تأكيد الكود.
//   2) دخول بعد كده بكود على الإيميل بدون باسورد (الباسورد يفضل كطريق احتياطي في /api/login).
//   3) لو الحساب عليه تطبيق أوثنتيكيتور، الكود التاني (code2fa) مطلوب بعد كود الإيميل.
// على التيست بدون SMTP: الكود بيتكتب في ملف DIZIEL_OTP_ECHO_FILE.
const fs = require('node:fs');
const D = require('./db'); const EX = require('./extras');
const OTP = require('./otp'); const ML = require('./mail');

const hits = new Map();
function limited(key, max, ms) { const now = Date.now(); let r = hits.get(key); if (!r || now - r.t > ms) { r = { n: 0, t: now }; hits.set(key, r); } r.n++; if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 3600000) hits.delete(k); return r.n > max; }
const norm = (v) => String(v || '').trim().toLowerCase().slice(0, 120);
const okMail = (e) => ML.EMAIL_RE.test(String(e || ''));
const digits = (v) => String(v || '').replace(/\D/g, '').slice(0, 8);

// عمود تأكيد الإيميل (مرة واحدة)
try {
  if (!D.db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'email_verified')) {
    D.db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
    D.db.exec("UPDATE users SET email_verified=1 WHERE email IS NOT NULL AND email<>''");
  }
} catch (e) { }

async function deliver(u, code, subject) {
  // على التيست: الكود بيتكتب في ملف السجل (عشان الاختبار الآلي) وكمان بيتبعت إيميل حقيقي — ملف السجل ما بيمنعش الإرسال
  const echo = process.env.DIZIEL_OTP_ECHO_FILE; let logged = false;
  if (echo) { try { fs.appendFileSync(echo, `${u.username} ${u.email || ''} ${code}\n`); logged = true; } catch (e) { } }
  const em = String(u.email || '').trim();
  // 2026-12-15: عنوان مستحيل توصّله ≠ فشل إرسال. الحالة منفصلة وبتتسجل، والرد للمستخدم يفضل عام (مفيش تسريب لوجود حساب).
  if (em && !ML.deliverable(em)) { try { D.audit(u.username, 'otp_email_blocked', 'users', u.username, { email: em }); } catch (e) { } return logged ? 'echo' : 'blocked'; }
  let mailed = false;
  try {
    if (ML.config() && ML.EMAIL_RE.test(em)) {
      const m = ML.render(subject, [`كود التحقق: ${code}`, 'الكود صالح 5 دقايق ويُستخدم مرة واحدة.', 'لو ما طلبتش الكود تجاهل الرسالة.']);
      const r = await ML.send([{ to: em, subject, text: m.text, html: m.html }]); mailed = !!(r && r.sent);
    }
  } catch (e) { mailed = false; }
  if (mailed) return 'mail';
  if (logged) return 'echo';
  return null;
}
// 2026-12-09: issue() بيرجّع {code,cookie}. الكائن كله كان بيتحط في القالب فيطلع [object Object]، والكوكي (nonce) كان بيضيع فالتحقق مستحيل ينجح
async function issueAndDeliver(u, subject, did) { const oc = OTP.issue(u, did); if (!oc || oc.limited) return { via: 'cooldown', cookie: null }; const via = await deliver(u, oc.code, subject); return { via: via || 'failed', cookie: oc.cookie || null }; }
const userByEmail = (email) => okMail(email) ? D.db.prepare('SELECT * FROM users WHERE lower(email)=?').get(norm(email)) : null;
const userByPhone = (phone) => { const p = String(phone || '').replace(/[^\d]/g, ''); return p ? D.db.prepare('SELECT * FROM users WHERE username=? OR phone=?').get(p, p) : null; };
const maskEmail = (e) => OTP.mask(e);

async function route({ req, res, p, method, send, readBody, bad, HttpErr, ip, newSession }) {
  // ---------- تأكيد كود التسجيل ----------
  if (p[0] === 'signup' && p[1] === 'verify' && !p[2] && method === 'POST') {
    if (limited('sv|' + ip, 60, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
    const b = await readBody(req);
    const u = userByPhone(b.phone) || userByEmail(b.email);
    if (!u) throw bad('مفيش حساب بالبيانات دي. ابدأ التسجيل من الأول.');
    if (!u.active) throw new HttpErr(403, 'الحساب معطّل. تواصل مع الشركة.');
    if (u.role !== require('./onboard').ROLE) throw bad('الحساب ده متأكد بالفعل — سجّل الدخول بكود الإيميل.');
    if (!OTP.verify(u, digits(b.code), OTP.bindOf(req))) { D.audit(u.username, 'signup_otp_fail', 'users', u.username); return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true; }
    D.db.prepare('UPDATE users SET email_verified=1, last_login=? WHERE id=?').run(D.now(), u.id);
    D.audit(u.username, 'signup_email_verified', 'users', u.username);
    return send(res, 200, { ok: true }, { 'Set-Cookie': newSession(u.id) }), true;
  }
  // ---------- إعادة إرسال كود التسجيل ----------
  if (p[0] === 'signup' && p[1] === 'resend' && !p[2] && method === 'POST') {
    if (limited('sr|' + ip, 20, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
    const b = await readBody(req); const u = userByPhone(b.phone) || userByEmail(b.email);
    if (!u || !u.active || u.role !== require('./onboard').ROLE) throw bad('مفيش تسجيل مستني تأكيد بالبيانات دي.');
    const rr = await issueAndDeliver(u, 'كود تأكيد الحساب — ديزل', OTP.bindOf(req).did); const via = rr.via;
    if (via === 'cooldown') return send(res, 200, { ok: true, need_email_otp: true, email: maskEmail(u.email), cooldown: true }), true;
    if (via === 'failed') throw new HttpErr(503, 'تعذر إرسال الكود. حاول بعد شوية.');
    D.audit(u.username, 'signup_otp_resend', 'users', u.username, { via });
    return send(res, 200, { ok: true, need_email_otp: true, email: maskEmail(u.email) }, rr.cookie ? { 'Set-Cookie': rr.cookie } : undefined), true;
  }
  // ---------- طلب كود دخول على الإيميل ----------
  if (p[0] === 'login' && p[1] === 'email' && !p[2] && method === 'POST') {
    if (limited('le|' + ip, 30, 3600000)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد شوية');
    const b = await readBody(req); const email = norm(b.email);
    if (!okMail(email)) throw bad('اكتب إيميل صحيح، مثال: name@gmail.com');
    const u = userByEmail(email);
    let cooldown = false;
    let otpCookie = null;
    if (u && u.active) { const rr = await issueAndDeliver(u, 'كود الدخول — ديزل', OTP.bindOf(req).did); const via = rr.via; otpCookie = rr.cookie; cooldown = via === 'cooldown'; if (via !== 'cooldown') D.audit(u.username, 'login_email_otp_sent', 'users', u.username, { via }); }
    // رد عام في الحالتين: مفيش تسريب لوجود الإيميل من عدمه
    return send(res, 200, { ok: true, need_email_otp: true, email: maskEmail(email), cooldown }, otpCookie ? { 'Set-Cookie': otpCookie } : undefined), true;
  }
  // ---------- تأكيد كود الدخول ----------
  if (p[0] === 'login' && p[1] === 'email' && p[2] === 'verify' && method === 'POST') {
    if (limited('lv|' + ip, 60, 3600000)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد شوية');
    const b = await readBody(req); const u = userByEmail(b.email);
    if (!u || !u.active) return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true;
    if (!OTP.verify(u, digits(b.code), OTP.bindOf(req))) { D.audit(u.username, 'login_email_otp_fail', 'users', u.username); return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true; }
    if (EX.FEATURES.twofa && u.totp_enabled) {
      if (!b.code2fa) return send(res, 401, { error: 'أدخل كود تطبيق الأكواد كمان', need2fa: true }), true;
      if (!EX.check2fa(u, String(b.code2fa))) { D.audit(u.username, 'login_2fa_fail', 'users', u.username); return send(res, 401, { error: 'كود تطبيق الأكواد غير صحيح', need2fa: true }), true; }
    }
    const DV = require('./devices');
    const didOld = (String(req.headers.cookie || '').match(/(?:^|;\s*)did=([a-f0-9]{32})/) || [])[1];
    const did = DV.validDid(didOld) ? didOld : DV.newDid();
    const cks = [];
    if (!DV.validDid(didOld)) cks.push(`did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
    const ownerDevice = require('./guards').loginGuard(u, { did, ua: req.headers['user-agent'], ip, req, device_code: b.device_code });
    if (ownerDevice && ownerDevice.action) D.audit(u.username, ownerDevice.action, 'users', u.username, { via: 'email_otp' });
    if (ownerDevice && ownerDevice.status) {
      const error = new HttpErr(ownerDevice.status, ownerDevice.msg);
      if (ownerDevice.need_device_code) error.extra = { need_device_code: true };
      if (cks[0]) error.ck = cks[0];
      throw error;
    }
    D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id);
    D.audit(u.username, 'login_email_ok', 'users', u.username);
    const sck = newSession(u.id); cks.push(sck); DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cks }), true;
  }
  return false;
}
module.exports = { route, deliver, issueAndDeliver, userByEmail, userByPhone, okMail, norm, maskEmail };
