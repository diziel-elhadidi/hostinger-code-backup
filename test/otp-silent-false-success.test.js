'use strict';
// ============================================================================
// test/otp-silent-false-success.test.js — OTP-SILENT-FALSE-SUCCESS
//   العيب: مسار «ابعت كود الدخول» كان بيرد {ok:true} حتى لو الإرسال فشل فعليًا
//   (mail.js بيرفض، أو الإيميل مش متظبط) — العميل يقعد مستني كود مش جاي.
//   الإصلاح بدون كسر قرار «رد عام لا يسرب وجود الإيميل»:
//     ١) إرسال فاشل للحساب → صف الكود بيتشال، فمفيش كولداون والعميل يجرّب تاني فورًا.
//     ٢) إيميل النظام نفسه مش متظبط (حالة عامة مش خاصة بحساب) → الرد فيه delivery:'unavailable'.
//   التيست بينادي emailauth.route مباشرة (مسار عام، مش محتاج جلسة) وبيمسك الرد.
//   node test/otp-silent-false-success.test.js
// ============================================================================
const H = require('./_evharness').boot('otpsilent');
const D = H.D;
const ML = require('../mail');
const EA = require('../emailauth');

class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } }
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

async function askEmail(email) {
  const out = { status: null, body: null, headers: null };
  const req = { headers: { 'user-agent': 'test', cookie: '' }, socket: { remoteAddress: '1.2.3.4' } };
  const res = {};
  const send = (r, status, body, headers) => { out.status = status; out.body = body; out.headers = headers || null; return true; };
  const handled = await EA.route({ req, res, p: ['login', 'email'], method: 'POST', send, readBody: async () => ({ email }), bad, HttpErr, ip: '1.2.3.4', newSession: () => 'sess' });
  return Object.assign(out, { handled: !!handled });
}

(async () => {
  const origConfig = ML.config, origSend = ML.send;
  const mk = (name, email) => { const id = H.user(name, 'portal'); try { D.db.prepare('UPDATE users SET email=?, active=1 WHERE id=?').run(email, id); } catch (e) { } return id; };

  // ١) إيميل النظام مش متظبط → الرد بيقول unavailable مش «اتبعت»
  ML.config = () => null;
  const uid1 = mk('otp-user1', 'otp1@gmail.com');
  const r1 = await askEmail('otp1@gmail.com');
  H.ok('١) المسار اتنادى فعلًا', r1.handled === true, 'handled=' + r1.handled);
  H.ok('١) الرد فيه delivery=unavailable', !!(r1.body && r1.body.delivery === 'unavailable'), JSON.stringify(r1.body).slice(0, 220));
  H.ok('١) الرد لسه عام (ok + need_email_otp، مفيش تسريب وجود)', !!(r1.body && r1.body.ok === true && r1.body.need_email_otp === true), JSON.stringify(r1.body).slice(0, 160));

  // ٢) الإرسال بيرفض للحساب → مفيش كولداون كاذب على إعادة الطلب
  ML.config = () => ({ host: 'smtp.example.com', port: 465, user: 'u', pass: 'p' });
  ML.send = async () => ({ sent: false });
  const uid2 = mk('otp-user2', 'otp2@gmail.com');
  const r2 = await askEmail('otp2@gmail.com');
  H.ok('٢) طلب أول بيرد 200', r2.status === 200 && !!(r2.body && r2.body.ok === true), r2.status + ' ' + JSON.stringify(r2.body).slice(0, 140));
  const row = D.db.prepare('SELECT * FROM login_otp WHERE user_id=?').get(uid2);
  H.ok('٢) صف الكود اتشال بعد إرسال فاشل (مفيش كولداون كاذب)', !row, row ? 'الصف لسه موجود' : 'اتشال');
  const r3 = await askEmail('otp2@gmail.com');
  H.ok('٢) إعادة الطلب فورًا مش متقفولة بكولداون', !!(r3.body && r3.body.cooldown === false), JSON.stringify(r3.body).slice(0, 200));

  // ٣) الإرسال بينجح → مفيش delivery ولا كولداون
  ML.send = async () => ({ sent: true });
  const uid3 = mk('otp-user3', 'otp3@gmail.com');
  const r4 = await askEmail('otp3@gmail.com');
  H.ok('٣) إرسال ناجح ما بيعلّمش unavailable', !!(r4.body && !r4.body.delivery), JSON.stringify(r4.body).slice(0, 200));
  const row3 = D.db.prepare('SELECT * FROM login_otp WHERE user_id=?').get(uid3);
  H.ok('٣) وكود الحساب اللي اتبعتله موجود فعلًا', !!row3, row3 ? 'موجود' : 'مفيش صف');

  ML.config = origConfig; ML.send = origSend;
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
