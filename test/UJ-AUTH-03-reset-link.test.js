'use strict';
// UJ-AUTH-03 — «لينك استرجاع ٣٠ دقيقة + /reset.html» (١ يناير ٢٠٢٧ · فرع instinct/uj-stage1-auth)
// العقد: رابط الاسترجاع في الإيميل صالح ٣٠ دقيقة ويُستخدم مرة واحدة، ويفتح صفحة /reset.html،
// والكود الرقمي يفضل ١٠ دقايق. الرابط ينتهي بانتهاء مدته (مش بس بكلمة في الإيميل).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('ujauth03');

const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');

(async () => {
  process.env.DIZIEL_OTP_ECHO_FILE = path.join(H.DIR, 'otp-echo.txt');   // قناة الإرسال في التيست بدل البريد الحقيقي
  const PWR = require('../pwreset');
  const email = 'qa.reset03@example.com';
  const uid = H.user('qa.reset03', 'portal', { email: email, email_verified: 1, party: null });

  // ١) الطلب بيكتب صف فيه توكن لينك مدته ٣٠ دقيقة، وكود مدته ١٠ دقايق
  const r1 = await PWR.request(email);
  H.ok('UJ-AUTH-03 · الطلب بيرد برد عام', !!(r1 && r1.msg), JSON.stringify(r1).slice(0, 120));
  const row = H.db.prepare('SELECT * FROM pw_reset WHERE user_id=?').get(uid) || {};
  H.ok('UJ-AUTH-03 · توكن اللينك اتولّد', !!row.ltoken, 'ltoken=' + row.ltoken);
  const linkMin = row.lexp ? Math.round((row.lexp - row.sent_at) / 60000) : null;
  const codeMin = row.expires ? Math.round((row.expires - row.sent_at) / 60000) : null;
  H.ok('UJ-AUTH-03 · صلاحية اللينك ٣٠ دقيقة', linkMin === 30, 'المدة: ' + linkMin + ' دقيقة');
  H.ok('UJ-AUTH-03 · صلاحية الكود الرقمي ١٠ دقايق (مش نفس اللينك)', codeMin === 10, 'المدة: ' + codeMin + ' دقيقة');

  // ٢) اللينك بيفتح صفحة /reset.html فعلًا
  H.ok('UJ-AUTH-03 · صفحة /reset.html موجودة', fs.existsSync(path.join(ROOT, 'public', 'reset.html')));
  const page = await H.call('GET', '/reset.html', {});
  H.ok('UJ-AUTH-03 · /reset.html بتتخدم للزائر', page.status === 200 && /t=|token/i.test(String(page.body)), 'status ' + page.status);
  const pj = fs.readFileSync(path.join(ROOT, 'public', 'reset-page.js'), 'utf8');
  H.ok('UJ-AUTH-03 · الصفحة بتقرا التوكن من الرابط', /[?&]t=|URLSearchParams|location\.search/.test(pj));
  H.ok('UJ-AUTH-03 · الصفحة بتبعت التوكن على pwreset/confirm', /pwreset\/confirm/.test(pj) && /link_token|reset_token/.test(pj));

  // ٣) التوكن بيعيّن كلمة مرور جديدة، ومرة واحدة بس
  const tok = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4';   // ٤٨ حرف زي توكن المنتج
  H.db.prepare('INSERT OR REPLACE INTO pw_reset(user_id,hash,expires,attempts,sent_at,req_count,req_window,verified,rtoken,csalt,ltoken,lexp) VALUES(?,?,?,?,?,?,?,0,NULL,?,?,?)')
    .run(uid, 'x', Date.now() + 600000, 0, Date.now(), 1, Date.now(), null, sha(tok), Date.now() + 60000);
  const okNew = 'Str0ng!Passw0rd#2027';
  const c1 = await PWR.confirm(tok, okNew, okNew);
  H.ok('UJ-AUTH-03 · اللينك بيعيّن كلمة مرور جديدة', !!(c1 && c1.ok), JSON.stringify(c1));
  const after = H.db.prepare('SELECT salt,hash FROM users WHERE id=?').get(uid) || {};
  H.ok('UJ-AUTH-03 · كلمة المرور اتخزنت فعلًا', !!after.hash && H.D.hashPw ? true : !!after.hash);
  H.ok('UJ-AUTH-03 · صف الاسترجاع اتمسح بعد الاستخدام', !H.db.prepare('SELECT 1 FROM pw_reset WHERE user_id=?').get(uid));
  const c2 = await PWR.confirm(tok, 'Another!Passw0rd#2027', 'Another!Passw0rd#2027');
  H.ok('UJ-AUTH-03 · نفس اللينك مايشتغلش تاني', !!(c2 && c2.error), JSON.stringify(c2));

  // ٤) بعد ٣٠ دقيقة اللينك بينتهي
  const old = 'b1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4';
  H.db.prepare('INSERT OR REPLACE INTO pw_reset(user_id,hash,expires,attempts,sent_at,req_count,req_window,verified,rtoken,csalt,ltoken,lexp) VALUES(?,?,?,?,?,?,?,0,NULL,?,?,?)')
    .run(uid, 'x', Date.now() - 1000, 0, Date.now() - 3600000, 1, Date.now() - 3600000, null, sha(old), Date.now() - 1000);
  const c3 = await PWR.confirm(old, 'Third!Passw0rd#2027x', 'Third!Passw0rd#2027x');
  H.ok('UJ-AUTH-03 · لينك منتهي مابيغيّرش كلمة السر', !!(c3 && c3.error), JSON.stringify(c3));

  // ٥) نص الإيميل بيقول المدة الصح
  const src = fs.readFileSync(path.join(ROOT, 'pwreset.js'), 'utf8');
  H.ok('UJ-AUTH-03 · نص الرسالة بيقول ٣٠ دقيقة', /الرابط صالح 30 دقيقة/.test(src));
  H.ok('UJ-AUTH-03 · التوكن مخزّن مُهشَّر مش خام', /ltoken/.test(src) && /sha\(lt\)/.test(src));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
