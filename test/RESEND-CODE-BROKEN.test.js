'use strict';
// ============================================================================
// RESEND-CODE-BROKEN — «ابعت الكود تاني» على شاشة الدخول
// ----------------------------------------------------------------------------
// العيب: الزرار (public/app.js:872) بينادي POST /api/login تاني بنفس الاسم/الباسورد.
//   وفرع «الإيميل مش متأكد» (server.js:2623) كان بيرد ٤٠٣ `need_email_otp` **من غير ما يبعت
//   أي كود** — فالمستخدم يشوف «أرسلنا كودًا» ومفيش كود، والزرار يعيد نفس الرد للأبد.
//   والكود اللي الشاشة بتتحقق منه هو `login_otp` (POST /api/login بحقل otp)، مش `client_otp`
//   بتاع /api/auth/otp/send — فالإرسال لازم يحصل في نفس المسار.
// التيست: كل نداء دخول (بكلمة سر صحيحة وإيميل غير متأكد) لازم يعمل كود جديد في login_otp
//   ويحاول يبعته. الضابط السالب: قبل الإصلاح مفيش صف كود خالص بعد النداء الأول والتاني.
//
// node test/RESEND-CODE-BROKEN.test.js
// ============================================================================
const H = require('./_evharness').boot('resend');
const D = H.D;
const now = D.now();
for (const [t, c, ty] of [['users', 'it_officer', 'TEXT'], ['tasks', 'verified_at', 'TEXT'], ['tasks', 'verified_by', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
}
// قناة الإرسال: بنستبدلها في التيست بس عشان نقيس «الكود اتبعت» من غير SMTP حقيقي.
// الهارنس بيشغّل الدخول بوضع سريع (DIZIEL_TEST_FAST_LOGIN=1) اللي بيتخطى كود الدخول خالص —
// بنقفله هنا عشان نقيس المسار الحقيقي اللي المستخدم بيشوفه.
process.env.DIZIEL_TEST_FAST_LOGIN = '0';
process.env.DIZIEL_BREAKGLASS = '0';
const CH = require('./../channels');
let SENT = [];
// القناة الفعلية هي instance من channels.active() — بنستبدل send بتاعتها، مش بتاعة الموديول
try {
  const _inst = CH.active();
  _inst.send = async (u, code) => { SENT.push({ user: u.username, code: String(code) }); return true; };
} catch (e) { console.log('WARN stub: ' + e.message); }

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => {
  if (cond) { PASS++; console.log('✓ ' + label); }
  else { FAILS.push(label + ' :: ' + JSON.stringify(x === undefined ? null : x)); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
};

H.ins('parties', { code: 'CD-RS', name: 'عميل إعادة الكود', type: 'عميل', status: 'نشط', approval: 'معتمد', client_class: 'فرد', created_at: now });
const PW = 'Res!pass12345';
// العمود TEXT: '0' كنص بيبقى truthy فبوابة «أكّد بريدك» ما بتفتحش — الفاضي هو اللي يعني غير متأكد
const UID = H.user('resend_client', 'portal', { party: 'CD-RS', email: 'resend.client.rs@gmail.com', email_verified: '' });
const h = D.hashPw(PW);
D.db.prepare('UPDATE users SET salt=?, hash=? WHERE id=?').run(h.salt, h.hash, UID);
const EMAIL = D.db.prepare('SELECT email FROM users WHERE id=?').get(UID).email;
const otpRow = () => { try { return D.db.prepare('SELECT hash, sent_at FROM login_otp WHERE user_id=?').get(UID) || null; } catch (e) { return null; } };
const login = () => H.call('POST', '/api/login', { body: { username: 'resend_client', password: PW } });

(async () => {
  console.log('\n=== ١) أول دخول: ٤٠٣ «أكّد بريدك» + كود اتبعت فعلًا ===');
  SENT = [];
  const r1 = await login();
  ok(r1.status === 403 && r1.json && r1.json.need_email_otp === true, 'أول نداء ⇒ ٤٠٣ need_email_otp', r1.status + ' ' + String(r1.body).slice(0, 160));
  ok(SENT.length === 1, 'الكود اتبعت على القناة (نداء واحد)', SENT.length);
  ok(r1.json && r1.json.resend_sent === true, 'الرد بيقول resend_sent=true عشان الشاشة تعرف', r1.json && r1.json.resend_sent);
  const row1 = otpRow();
  ok(!!row1, 'صف كود في login_otp بعد أول نداء (قبل الإصلاح: مفيش)', row1);

  console.log('\n=== ٢) الزرار: نفس النداء تاني ⇒ كود جديد مش نفس الرد الفاضي ===');
  // فترة الانتظار بين الإرسالين (OTP.COOLDOWN) — بنشيل الصف كانها انتهت، من غير ما التيست ينام دقيقة
  try { D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(UID); } catch (e) { }
  SENT = [];
  const r2 = await login();
  ok(r2.status === 403, 'إعادة الإرسال ⇒ ٤٠٣ (نفس البوابة، مفيش تخفيف)', r2.status);
  ok(SENT.length === 1, 'إعادة الإرسال بعتت كود تاني على القناة', SENT.length);
  const row2 = otpRow();
  ok(!!row2 && row1 && row2.hash !== row1.hash, 'كود جديد فعليًا (البصمة اتغيرت)', { before: row1 && row1.hash, after: row2 && row2.hash });
  ok(SENT[0] && SENT[0].user === 'resend_client', 'الكود اتبعت لحساب صاحبه', SENT[0]);

  console.log('\n=== ٣) البوابة نفسها ما اتفتحتش: مفيش جلسة من غير الكود ===');
  const cookies = String((r2.headers && r2.headers['Set-Cookie']) || '');
  ok(!/sid=/.test(cookies), 'رد الـ٤٠٣ مش بيرجّع جلسة', cookies.slice(0, 80));

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log(FAILS.join('\n')); process.exitCode = 1; }
  H.done({ pass: PASS, fail: FAILS.length });
})();
