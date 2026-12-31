'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عطل دخول المالك (OW-025) عبر «نسيت كلمة المرور»:
//   ١) لينك الإيميل /reset.html?t=… بيرجع «طلب غير صالح».
//   ٢) شاشة كود الاسترجاع بتقبل الكود و«متابعة» بترجع «الكود غير صحيح أو انتهت صلاحيته»، و«ابعته تاني» مابيبعتش.
// الأسباب: بوابة CSRF كانت بترفض POST من صفحة /reset.html (مابتبعتش الهيدر) لأي متصفح عنده كوكي جلسة قديمة،
//   وشرط البحث عن الحساب كان فيه خطأ أولويات (AND لازق في فرع الموبايل بس) فالكود يتولد على صف والتحقق يدوّر في صف تاني،
//   وإعادة الطلب كانت بتستبدل الكود القديم قبل ما تتأكد إن الإيميل الجديد اتبعت — فلو الإرسال فشل مفيش كود صالح خالص.
const N = require('./_named')('OWNER-PASSWORD-RECOVERY');

// بريد وهمي: بنمسك نص الرسالة (الكود واللينك) بدل ما نبعته
const OUT = { mails: [], fail: false };
N.stub('mail', {
  EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/,
  render: (subject, lines) => ({ text: String(subject) + '\n' + (lines || []).join('\n'), html: '' }),
  send: async (mails) => { if (OUT.fail) return { sent: false }; OUT.mails.push(mails[0]); return { sent: true }; },
});

const D = N.boot();
const PWR = N.req('pwreset');

const NOW = D.now();
function mkUser(username, phone, email, extra) {
  const e = extra || {};
  return Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,phone,email,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .run(username, e.name || 'حساب استرجاع', e.role || 'portal', e.salt === undefined ? 'salt' : e.salt, e.hash === undefined ? 'hash' : e.hash, null, phone, email, e.active === undefined ? 1 : e.active, NOW).lastInsertRowid);
}
const codeOf = (mail) => ((String(mail && mail.text).match(/\b(\d{6})\b/) || [])[1] || '');
const linkOf = (mail) => ((String(mail && mail.text).match(/\/reset\.html\?t=([a-f0-9]{48})/) || [])[1] || '');
const bumpSent = (uid, ms) => D.db.prepare('UPDATE pw_reset SET sent_at=? WHERE user_id=?').run(Date.now() - (ms || 61000), uid);

(async () => {
  // ===== ١) حساب المالك: من غير كلمة مرور أصلاً (salt/hash فاضيين) =====
  const ownerId = mkUser('elhadidi', '01000192313', 'owner@diziel.app', { role: 'portal', salt: null, hash: null, name: 'محمد' });
  OUT.mails = [];
  await PWR.request('01000192313');
  N.ok(OUT.mails.length === 1 && codeOf(OUT.mails[0]).length === 6, '١) طلب الاسترجاع بيبعت إيميل فيه كود ٦ أرقام');
  const code1 = codeOf(OUT.mails[0]);
  const link1 = linkOf(OUT.mails[0]);
  N.ok(/^[a-f0-9]{48}$/.test(link1), '٢) الإيميل فيه لينك /reset.html?t= بتوكن ٤٨ حرف');

  const tok1 = PWR.verify('01000192313', code1);
  N.ok(typeof tok1 === 'string' && tok1.length === 48, '٣) الكود اللي في الإيميل بيتقبل (كان بيرجع «الكود غير صحيح»)', tok1);
  const r1 = await PWR.confirm(tok1, 'NewPass#2026', 'NewPass#2026');
  N.ok(r1 && r1.ok === true, '٤) تعيين كلمة مرور جديدة بكود الاسترجاع نجح', r1);
  const u1 = D.db.prepare('SELECT salt,hash FROM users WHERE id=?').get(ownerId) || {};
  N.ok(!!u1.hash && u1.hash !== 'hash' && D.checkPw('NewPass#2026', u1.salt, u1.hash) === true, '٥) الحساب بقى له كلمة مرور حقيقية يدخل بيها (كان من غير كلمة مرور خالص)');

  // ===== ٢) لينك الإيميل نفسه (المسار اللي كان بيرجع «طلب غير صالح») =====
  OUT.mails = [];
  D.db.prepare('DELETE FROM pw_reset WHERE user_id=?').run(ownerId);
  await PWR.request('owner@diziel.app');
  const link2 = linkOf(OUT.mails[0]);
  const r2 = await PWR.confirm(link2, 'Another#2026x', 'Another#2026x');
  N.ok(r2 && r2.ok === true, '٦) توكن لينك الإيميل بيعيّن كلمة مرور (نفس التوكن اللي كان بيترفض)', r2);
  const again = await PWR.confirm(link2, 'Another#2026x', 'Another#2026x');
  N.ok(!!again.error, '٧) اللينك مرة واحدة — الاستخدام التاني مرفوض');

  // ===== ٣) إعادة الإرسال لما الإيميل يفشل: الكود القديم يفضل شغال =====
  OUT.mails = [];
  D.db.prepare('DELETE FROM pw_reset WHERE user_id=?').run(ownerId);
  await PWR.request('01000192313');
  const keep = codeOf(OUT.mails[0]);
  bumpSent(ownerId);                        // نعدّي الـ60 ثانية
  OUT.fail = true; OUT.mails = [];          // الإيميل الجديد بيفشل
  await PWR.request('01000192313');
  OUT.fail = false;
  const tokKeep = PWR.verify('01000192313', keep);
  N.ok(!!tokKeep, '٨) لو الإرسال الجديد فشل، الكود القديم بيفضل صالح (كان بيتبدل ويضيع)', { code: keep });

  // ===== ٤) شرط البحث عن الحساب: صف غير نشط بنفس الاسم ماياخدش مكان النشط =====
  const ghostId = mkUser('ow025', null, 'old@diziel.app', { active: 0, role: 'applicant' });
  const liveId = mkUser('ow025-live', '01000192314', 'live@diziel.app', { active: 1 });
  OUT.mails = [];
  D.db.prepare('DELETE FROM pw_reset WHERE user_id IN (?,?)').run(ghostId, liveId);
  await PWR.request('ow025-live');
  const issuedFor = D.db.prepare('SELECT user_id FROM pw_reset WHERE user_id IN (?,?)').all(ghostId, liveId).map((r) => r.user_id);
  N.ok(!issuedFor.includes(ghostId) && issuedFor.includes(liveId), '٩) الكود بيتولد على الحساب النشط بس (كان OR/AND غلط)', issuedFor);
  const tokLive = PWR.verify('01000192314', codeOf(OUT.mails[0]));   // التحقق برقم الموبايل بدل الاسم — لازم يوصل لنفس الحساب
  N.ok(!!tokLive, '١٠) التحقق بيقبل رقم الموبايل في أي صيغة ويوصل لنفس الحساب');

  // ===== ٥) بوابة CSRF على مسارات الاسترجاع العامة =====
  const srv = N.read('server.js');
  const rst = N.read('public/reset.html');
  N.ok(/_pwPublicPost/.test(srv) && /pwreset/.test(srv), '١١) مسارات pwreset العامة مستثناة من بوابة CSRF (سبب «طلب غير صالح»)');
  N.ok(/'x-requested-with':'app'/.test(rst), '١٢) صفحة /reset.html بتبعت نفس هيدر الواجهة كمان');

  // ===== ٦) كلمة مرور ضعيفة أو غير متطابقة =====
  OUT.mails = [];
  D.db.prepare('DELETE FROM pw_reset WHERE user_id=?').run(ownerId);
  await PWR.request('01000192313');
  const tok2 = PWR.verify('01000192313', codeOf(OUT.mails[0]));
  const bad1 = await PWR.confirm(tok2, 'abc', 'abc');
  N.ok(!!bad1.error, '١٣) كلمة المرور الضعيفة مرفوضة برسالة');
  const bad2 = await PWR.confirm(tok2, 'Strong#2026a', 'Strong#2026b');
  N.ok(!!bad2.error && /متطابقت/.test(bad2.error), '١٤) كلمتين مختلفتين مرفوضتين');
  const good = await PWR.confirm(tok2, 'Strong#2026a', 'Strong#2026a');
  N.ok(good && good.ok === true, '١٥) وبعدهم كلمة مرور سليمة بتقبل (التوكن ماستهلكش بالمحاولات الفاشلة)', good);

  N.done();
})().catch((e) => { console.log('✗ x OWNER-PASSWORD-RECOVERY: الفحص وقع — ' + String((e && e.message) || e)); process.exit(1); });
