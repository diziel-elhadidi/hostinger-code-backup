'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند OTP-SILENT-FALSE-SUCCESS («إرسال كود الدخول بيرجّع اتبعت لعنوان البريد بيرفضه»):
// الفحص بيتأكد إن الرد مابقاش «اتبعت» على طول في حالة إن الإيميل واقع أصلًا، وإن فشل الإرسال لحساب
// مابيسيبش كولداون (يقدر يجرّب تاني فورًا)، وإن الرد العام ما بيسربش وجود الحساب، وفيه سطر مساعدة ثابت.
const N = require('./_named')('OTP-SILENT-FALSE-SUCCESS');
const fs = require('fs');

const SRC = N.read('emailauth.js');
N.ok(/OTP-SILENT-FALSE-SUCCESS/.test(SRC), '١) البند مذكور في الكود نفسه (تتبّع الإصلاح)');
N.ok(/if \(via === 'failed'\) \{ try \{ D\.db\.prepare\('DELETE FROM login_otp WHERE user_id=\?'\)\.run\(u\.id\)/.test(SRC), '٢) إرسال فاشل ⇒ صف الكود بيتشال (مفيش كولداون على الفشل)');
N.ok(/if \(_mailDown\) \{ _body\.delivery = 'unavailable'/.test(SRC), '٣) إيميل النظام مش متظبط ⇒ الرد بيقول delivery=unavailable بدل «اتبعت»');
N.ok(/لو الكود مجالكش في دقيقتين/.test(SRC), '٤) سطر مساعدة ثابت في الرد (مش بيسرب وجود الحساب)');
N.ok(/const _body = \{ ok: true, need_email_otp: true, email: maskEmail\(email\), cooldown \};/.test(SRC), '٥) شكل الرد واحد لكل الحسابات (نفس المفاتيح) — مفيش تسريب وجود');

// الوظائف الفعلية: deliver/issueAndDeliver
const OUT = { mails: [], fail: false, blocked: false };
N.stub('mail', {
  EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
  config: () => ({ user: 'x' }),
  deliverable: () => !OUT.blocked,
  render: (s, l) => ({ text: s + '\n' + (l || []).join('\n'), html: '' }),
  send: async (m) => { if (OUT.fail) return { sent: 0, err: 'رد سيرفر الإيميل: 550 mailbox unavailable' }; OUT.mails.push(m[0]); return { sent: 1, err: null }; },
});
const D = N.boot();
const EA = N.req('emailauth');
const OTP = N.req('otp');

const NOW = D.now();
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,email,created_at) VALUES('otp1','حساب كود','portal','s','h',1,'01000192001','otp1@diziel.app',?)").run(NOW).lastInsertRowid);
const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);

(async () => {
  // ١) إرسال ناجح
  OUT.mails = []; OUT.fail = false; OUT.blocked = false;
  const ok1 = await EA.issueAndDeliver(u, 'كود الدخول — ديزل', 'did-test');
  N.ok(ok1.via === 'mail' && OUT.mails.length === 1, '٦) إرسال ناجح ⇒ via=mail وإيميل واحد اتبعت', ok1.via);

  // ٢) الإيميل بيرفض الاستلام (5xx) ⇒ via=failed
  D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(uid);
  OUT.mails = []; OUT.fail = true;
  const f1 = await EA.issueAndDeliver(u, 'كود الدخول — ديزل', 'did-test');
  N.ok(f1.via === 'failed', '٧) رفض العنوان من السيرفر ⇒ via=failed (مش «اتبعت»)', f1.via);
  OUT.fail = false;

  // ٣) عنوان غير قابل للاستلام (محظور) ⇒ via=blocked ومفيش إرسال
  D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(uid);   // زي ما السيرفر بيعمل عند via=failed
  OUT.blocked = true; OUT.mails = [];
  const b1 = await EA.issueAndDeliver(u, 'كود الدخول — ديزل', 'did-test');
  N.ok(b1.via === 'blocked' && OUT.mails.length === 0, '٨) عنوان محظور/غير قابل للاستلام ⇒ via=blocked ومفيش محاولة إرسال', b1.via);
  OUT.blocked = false;

  // ٤) فشل الإرسال مابيسيبش كولداون: طلب جديد بعد الفشل بيبعت تاني فورًا
  D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(uid);
  OUT.fail = true; await EA.issueAndDeliver(u, 'كود الدخول — ديزل', 'did-a');
  D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(uid);   // نفس اللي السيرفر بيعمله عند الفشل
  OUT.fail = false; OUT.mails = [];
  const again = await EA.issueAndDeliver(u, 'كود الدخول — ديزل', 'did-b');
  N.ok(again.via === 'mail' && OUT.mails.length === 1, '٩) بعد فشل الإرسال، المحاولة اللي بعدها بتوصل كود جديد (مفيش كولداون)', again.via);

  // ٥) الكولداون بيمنع التكرار السريع (سلوك مقصود)
  const third = await EA.issueAndDeliver(u, 'كود الدخول — ديزل', 'did-c');
  N.ok(third.via === 'cooldown', '١٠) طلب تاني فورًا ⇒ cooldown (مقصود)', third.via);

  N.done();
})().catch((e) => { console.log('✗ x OTP-SILENT-FALSE-SUCCESS: الفحص وقع — ' + String((e && e.message) || e)); process.exit(1); });
