'use strict';
// التحقق بالإيميل (قرار محمد 2026-12-07 عبر Main):
//   1) كود تحقق على الإيميل عند التسجيل — لا جلسة قبل تأكيد الكود.
//   2) دخول بعد ذلك بكود على الإيميل بدون باسورد (الباسورد يبقى كطريق احتياطي في /api/login).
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
  // على التيست: الكود يُكتب في ملف السجل (لأجل الاختبار الآلي) وكذلك يُرسَل إيميل حقيقي — ملف السجل لا يمنع الإرسال
  const echo = process.env.DIZIEL_OTP_ECHO_FILE; let logged = false;
  if (echo) { try { fs.appendFileSync(echo, `${u.username} ${u.email || ''} ${code}\n`); logged = true; } catch (e) { } }
  const em = String(u.email || '').trim();
  // 2026-12-15: عنوان مستحيل الوصول إليه ≠ فشل إرسال. الحالة منفصلة وتُسجل، والرد للمستخدم يبقى عامًا (لا تسريب لوجود حساب).
  if (em && !ML.deliverable(em)) { try { D.audit(u.username, 'otp_email_blocked', 'users', u.username, { email: em }); } catch (e) { } return logged ? 'echo' : 'blocked'; }
  let mailed = false;
  try {
    if (ML.config() && ML.EMAIL_RE.test(em)) {
      const m = ML.render(subject, [`كود التحقق: ${code}`, 'الكود صالح ٥ دقائق ويُستخدم مرة واحدة.', 'لو ما طلبتش الكود تجاهل الرسالة.']);
      const r = await ML.send([{ to: em, subject, text: m.text, html: m.html }]); mailed = !!(r && r.sent);
    }
  } catch (e) { mailed = false; }
  if (mailed) return 'mail';
  if (logged) return 'echo';
  return null;
}
// 2026-12-09: issue() يرجع {code,cookie}. الكائن كله كان يُوضع في القالب فيخرج [object Object]، والكوكي (nonce) كان يضيع فالتحقق مستحيل أن ينجح
async function issueAndDeliver(u, subject, did) { const oc = OTP.issue(u, did); if (!oc) return { via: 'cooldown', cookie: null }; const via = await deliver(u, oc.code, subject); return { via: via || 'failed', cookie: oc.cookie || null }; }
const userByEmail = (email) => okMail(email) ? D.db.prepare('SELECT * FROM users WHERE lower(email)=?').get(norm(email)) : null;
const userByPhone = (phone) => { const p = String(phone || '').replace(/[^\d]/g, ''); return p ? D.db.prepare('SELECT * FROM users WHERE username=? OR phone=?').get(p, p) : null; };
const maskEmail = (e) => OTP.mask(e);

async function route({ req, res, p, method, send, readBody, bad, HttpErr, ip, newSession }) {
  // SIGNUP-EMAIL-VERIFY (٢٩ ديسمبر ٢٠٢٦): /api/signup/email/verify اسم صريح لنفس تحقق كود التسجيل.
  if (p[0] === 'signup' && p[1] === 'email' && p[2] === 'verify') { p[0] = 'signup'; p[1] = 'verify'; p.length = 2; }
  // ---------- تسجيل بالإيميل وحده (٢٩ ديسمبر ٢٠٢٦، قرار محمد) ----------
  //   إدخال الإيميل بس ⇒ حساب ناقص (من غير اسم/موبايل) + كود على الإيميل + جلسة بعد التحقق.
  //   الاسم والموبايل بيتطلبوا قبل أول طلب نقل، ومش شرط للتسجيل ولا للتصفح.
  if (p[0] === 'signup' && p[1] === 'email' && !p[2] && method === 'POST') {
    if (limited('se|' + ip, 20, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
    const b = await readBody(req);
    const email = norm(b.email);
    if (!okMail(email)) throw bad('اكتب إيميل صحيح، مثال: name@gmail.com');
    let u = userByEmail(email);
    // SIGNUP-EMAIL-AFTER-THE-FACT (٣١ ديسمبر ٢٠٢٦): قبل ما نعمل حساب جديد — لو الإيميل ده متسجل على طلب
    //   تسجيل موجود (اتضاف من «حسابي» بعد التسجيل) نربطه بالمستخدم بتاعه بدل ما نعمل حساب تاني لنفس الشخص.
    if (!u) {
      try {
        const _sg = D.db.prepare('SELECT user_id FROM signups WHERE lower(email)=? ORDER BY id DESC LIMIT 1').get(email);
        if (_sg && _sg.user_id) {
          const _u2 = D.db.prepare('SELECT * FROM users WHERE id=?').get(_sg.user_id);
          if (_u2 && !String(_u2.email || '').trim()) { D.db.prepare('UPDATE users SET email=?, email_verified=0 WHERE id=?').run(email, _u2.id); u = D.db.prepare('SELECT * FROM users WHERE id=?').get(_u2.id); }
        }
      } catch (e) { }
    }
    if (u && !u.active) throw new HttpErr(403, 'الحساب موقوف حالياً، فمش هينفع تدخل. لو لسه مسجّل جديد: استنى رسالة التفعيل من الشركة. لو حسابك قديم أو محتاج تفعيل: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.');
    if (!u) {
      const OB = require('./onboard');
      const uname = 'em' + require('node:crypto').randomBytes(6).toString('hex');
      const uid = Number(D.db.prepare('INSERT INTO users(username,name,role,salt,hash,perms,phone,email,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,1,0,?)').run(uname, '', OB.ROLE, null, null, null, null, email, D.now()).lastInsertRowid);
      u = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
      D.audit(uname, 'signup_email_only', 'users', uname, { email });
    }
    const rr = await issueAndDeliver(u, 'كود الدخول — ديزل', OTP.bindOf(req).did);
    if (rr.via === 'failed') throw new HttpErr(503, 'تعذر إرسال الكود. حاول بعد شوية.');
    if (rr.via === 'cooldown') return send(res, 200, { ok: true, need_email_otp: true, email: maskEmail(email), cooldown: true }), true;
    return send(res, 200, { ok: true, need_email_otp: true, email: maskEmail(email) }, rr.cookie ? { 'Set-Cookie': rr.cookie } : undefined), true;
  }

  // ---------- تأكيد كود التسجيل ----------
  if (p[0] === 'signup' && p[1] === 'verify' && !p[2] && method === 'POST') {
    if (limited('sv|' + ip, 60, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
    const b = await readBody(req);
    const u = userByPhone(b.phone) || userByEmail(b.email);
    if (!u) throw bad('لا يوجد حساب بهذه البيانات. ابدأ التسجيل من الأول.');
    if (!u.active) throw new HttpErr(403, 'الحساب موقوف حالياً، فمش هينفع تدخل. لو لسه مسجّل جديد: استنى رسالة التفعيل من الشركة. لو حسابك قديم أو محتاج تفعيل: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.');
    // SIGNUP-EMAIL-RULES (٢٩ ديسمبر ٢٠٢٦): عميل بيسجل بإيميل دوره بيتحوّل «بوابة» في التسجيل،
    //   فشرط «الدور لازم متقدم» كان بيرفض كوده ويقفل عليه مسار الكود بالإيميل. الشرط الصحيح:
    //   مفيش كود منتظر على الحساب ⇒ الحساب مؤكَّد بالفعل. لو فيه كود، التحقق نفسه (nonce + الكود) هو البوابة.
    const _otpWaiting = !!D.db.prepare('SELECT 1 FROM login_otp WHERE user_id=?').get(u.id);
    if (u.role !== require('./onboard').ROLE && !_otpWaiting) throw bad('هذا الحساب مؤكَّد بالفعل — سجّل الدخول بكود البريد.');
    if (!OTP.verify(u, digits(b.code), OTP.bindOf(req))) { D.audit(u.username, 'signup_otp_fail', 'users', u.username); return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true; }
    D.db.prepare('UPDATE users SET email_verified=1, last_login=? WHERE id=?').run(D.now(), u.id);
    D.audit(u.username, 'signup_email_verified', 'users', u.username);
    return send(res, 200, { ok: true }, { 'Set-Cookie': newSession(u.id) }), true;
  }
  // ---------- إعادة إرسال كود التسجيل ----------
  if (p[0] === 'signup' && p[1] === 'resend' && !p[2] && method === 'POST') {
    if (limited('sr|' + ip, 20, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
    const b = await readBody(req); const u = userByPhone(b.phone) || userByEmail(b.email);
    if (!u || !u.active || u.role !== require('./onboard').ROLE) throw bad('لا يوجد تسجيل في انتظار تأكيد بهذه البيانات.');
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
    // OTP-SILENT-FALSE-SUCCESS (٢٥ ديسمبر ٢٠٢٦): كان بيرد «اتبعت» حتى لو الإيميل اترفض فعليًا،
    // والعميل يقعد مستني كود مش جاي. الإصلاح بجزئين بدون ما نكسر قرار «رد عام لا يسرب وجود الإيميل»:
    //   ١) إرسال فاشل للحساب ده → صف الكود بيتشال، فمفيش كولداون والعميل يقدر يجرّب تاني فورًا.
    //   ٢) إيميل النظام نفسه مش متظبط (فشل عام مش خاص بحساب) → رد فيه delivery:'unavailable' للكل،
    //      وده ما بيسربش حاجة لأن الحالة واحدة لكل الطلبات.
    let _mailDown = false;
    if (u && u.active) {
      const rr = await issueAndDeliver(u, 'كود الدخول — ديزل', OTP.bindOf(req).did); const via = rr.via; otpCookie = rr.cookie; cooldown = via === 'cooldown';
      if (via === 'failed') { try { D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(u.id); } catch (e) { } }
      if (via !== 'cooldown') D.audit(u.username, 'login_email_otp_sent', 'users', u.username, { via });
    }
    try { _mailDown = !require('./mail').config(); } catch (e) { _mailDown = true; }
    //     رد عام في الحالتين: لا تسريب لوجود الإيميل من عدمه
    const _body = { ok: true, need_email_otp: true, email: maskEmail(email), cooldown };
    if (_mailDown) { _body.delivery = 'unavailable'; _body.note = 'إيميل النظام مش متظبط — الكود مش بيتبعت لحد ما الإدارة تظبطه'; }
    return send(res, 200, _body, otpCookie ? { 'Set-Cookie': otpCookie } : undefined), true;
  }
  // ---------- تأكيد كود الدخول ----------
  if (p[0] === 'login' && p[1] === 'email' && p[2] === 'verify' && method === 'POST') {
    if (limited('lv|' + ip, 60, 3600000)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد شوية');
    const b = await readBody(req); const u = userByEmail(b.email);
    if (!u || !u.active) return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true;
    if (!OTP.verify(u, digits(b.code), OTP.bindOf(req))) { D.audit(u.username, 'login_email_otp_fail', 'users', u.username); return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.', need_email_otp: true }), true; }
    // 2026-12-19 (مراجعة أمنية — بند ١٧): كود الإيميل لوحده كان بيدخّل بلا أي حارس دخول — القفل الطارئ وحظر الجهاز
    //   وموافقة الجهاز ووقف الشريك كلهم بيتخطّوا (اتأكد بتيست: الباسورد ٥٠٣ وقت القفل والكود ٢٠٠). نفس حارس مسار الباسورد هنا.
    { const DV2 = require('./devices');
      const _didOld = (String(req.headers.cookie || '').match(/(?:^|;\s*)did=([a-f0-9]{32})/) || [])[1];
      const _did = DV2.validDid(_didOld) ? _didOld : DV2.newDid();
      const G = require('./guards').loginGuard(u, { did: _did, ua: req.headers['user-agent'], ip, req, agent: String(req.headers['x-actor'] || '').toLowerCase() === 'agent' });
      if (G && G.status) { try { D.audit(u.username, G.action || 'login_blocked_email_otp', 'users', u.username, { via: 'email_otp' }); } catch (e) {} throw new HttpErr(G.status, G.msg); } }
    if (require('./flags').flagOn(D.getSettings().twofa_login_required) && EX.FEATURES.twofa && u.totp_enabled) {   // 2026-12-21: التحقق الثنائي مقفول في الدخول
      if (!b.code2fa) return send(res, 401, { error: 'أدخل كود تطبيق الأكواد أيضًا', need2fa: true }), true;
      if (!EX.check2fa(u, String(b.code2fa))) { D.audit(u.username, 'login_2fa_fail', 'users', u.username); return send(res, 401, { error: 'كود تطبيق الأكواد غير صحيح', need2fa: true }), true; }
    }
    const DV = require('./devices');
    const didOld = (String(req.headers.cookie || '').match(/(?:^|;\s*)did=([a-f0-9]{32})/) || [])[1];
    const did = DV.validDid(didOld) ? didOld : DV.newDid();
    const cks = [];
    if (!DV.validDid(didOld)) cks.push(`did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`);
    if (DV.isBlocked(u.id, did)) throw new HttpErr(403, 'هذا الجهاز محظور من حسابك. تواصل مع الإدارة.');
    D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id);
    D.audit(u.username, 'login_email_ok', 'users', u.username);
    const sck = newSession(u.id); cks.push(sck); DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cks }), true;
  }
  return false;
}
module.exports = { route, deliver, issueAndDeliver, userByEmail, userByPhone, okMail, norm, maskEmail };
