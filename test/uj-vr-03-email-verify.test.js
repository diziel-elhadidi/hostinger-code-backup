'use strict';
// ============================================================================
// UJ-VR-03 — توثيق الإيميل بكود (تسجيل + دخول)
//   node test/uj-vr-03-email-verify.test.js
//
// اللي البند بيقيسه: التسجيل ما بيديش جلسة قبل تأكيد كود الإيميل، والكود مربوط
// بمحاولة/جهاز واحد (nonce)، واستخدام واحد، وبعده الحساب بيبقى موثّق؛ والدخول
// بعد كده بكود على الإيميل بدون باسورد بنفس القواعد.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-vr03');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt'); process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Vr03!pass1234'; process.env.FEATURE_2FA = '0';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require('./_inproc')(server);

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
let ipN = 0;
const call = (m, url, opt) => _inproc(m, url, Object.assign({ ip: '10.6.' + (++ipN) + '.1' }, opt || {}));
const row = (sql, ...a) => D.db.prepare(sql).get(...a);

// سحب كوكي واحد من رؤوس الرد (Set-Cookie ممكن تكون مصفوفة)
function cookieOf(res, name) {
  const sc = res.headers['Set-Cookie'] || res.headers['set-cookie'];
  const list = Array.isArray(sc) ? sc : (sc ? [sc] : []);
  for (const c of list) { const m = String(c).match(new RegExp('(?:^|,\\s*)' + name + '=([^;]+)')); if (m) return name + '=' + m[1]; }
  return null;
}
// آخر كود اتكتب لده الإيميل في ملف الصدى
function lastCode(email) {
  const lines = fs.readFileSync(process.env.DIZIEL_OTP_ECHO_FILE, 'utf8').split('\n').filter(Boolean);
  const hit = lines.filter((l) => l.includes(email)).pop();
  return hit ? hit.trim().split(/\s+/).pop() : null;
}

(async () => {
try {
  const EMAIL = 'vr03-client@example.test';
  // ---------- ١) التسجيل: كود على الإيميل ومفيش جلسة ----------
  const su = await call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل توثيق إيميل', phone: '01030000001', email: EMAIL, password: 'Passw0rd!x', accept_terms: true, client_class: 'فرد', national_id: '29001011234567' } });
  ok(su.status === 200 && su.json.need_email_otp === true, '١) التسجيل بيرد «محتاج كود إيميل»', su.status + ' ' + JSON.stringify(su.json || {}).slice(0, 140));
  const dzo = cookieOf(su, 'dzo');
  ok(!!dzo, '٢) الكود مربوط بمحاولة واحدة (كوكي dzo اتبعت)', dzo);
  ok(!cookieOf(su, 'csid') && !cookieOf(su, 'sid'), '٣) مفيش جلسة قبل تأكيد الكود (مفيش csid/sid)', cookieOf(su, 'csid') || cookieOf(su, 'sid'));
  const u0 = row('SELECT * FROM users WHERE lower(email)=?', EMAIL);
  ok(!!u0 && !u0.email_verified, '٤) الحساب اتعمل بإيميل غير موثّق', u0 && u0.email_verified);
  const code = lastCode(EMAIL);
  ok(/^\d{6}$/.test(String(code || '')), '٥) الكود ٦ أرقام واتسجل للإرسال', code);

  // ---------- ٢) التحقق ----------
  const noBind = await call('POST', '/api/signup/verify', { body: { email: EMAIL, code } });
  ok(noBind.status === 401, '٦) كود صح من غير ربط المحاولة (بدون dzo) = ٤٠١ — مفيش تحقق عابر', noBind.status);
  const wrong = await call('POST', '/api/signup/verify', { body: { email: EMAIL, code: '000000' }, cookie: dzo });
  ok(wrong.status === 401 && wrong.json.need_email_otp === true, '٧) كود غلط = ٤٠١ مع إعادة طلب الكود', wrong.status + ' ' + JSON.stringify(wrong.json || {}).slice(0, 120));
  const good = await call('POST', '/api/signup/verify', { body: { email: EMAIL, code }, cookie: dzo });
  ok(good.status === 200, '٨) الكود الصح = ٢٠٠', good.status + ' ' + JSON.stringify(good.json || {}).slice(0, 120));
  const sid = cookieOf(good, 'csid') || cookieOf(good, 'sid');
  ok(!!sid, '٩) الجلسة بتتفتح بعد تأكيد الكود بس (csid للعميل)', sid);
  const u1 = row('SELECT * FROM users WHERE lower(email)=?', EMAIL);
  ok(!!u1 && !!u1.email_verified, '١٠) الحساب بقى موثّق الإيميل في القاعدة', u1 && u1.email_verified);
  const aud = row("SELECT * FROM audit WHERE action='signup_email_verified' AND code=? ORDER BY id DESC LIMIT 1", u1 && u1.username);
  ok(!!aud, '١١) التوثيق متسجل في سجل التدقيق', !!aud);
  const reuse = await call('POST', '/api/signup/verify', { body: { email: EMAIL, code }, cookie: dzo });
  ok(reuse.status !== 200, '١٢) نفس الكود مايتستخدمش تاني', reuse.status + ' ' + JSON.stringify(reuse.json || {}).slice(0, 100));

  // ---------- ٣) إعادة الإرسال: كولداون ----------
  const rs = await call('POST', '/api/signup/resend', { body: { email: EMAIL } });
  ok(rs.status !== 200 || rs.json.cooldown === true, '١٣) إعادة الإرسال فورًا بتقول «استنى» (كولداون) مش إرسال صامت', rs.status + ' ' + JSON.stringify(rs.json || {}).slice(0, 120));

  // ---------- ٤) الدخول بكود الإيميل بدون باسورد ----------
  const lg = await call('POST', '/api/login/email', { body: { email: EMAIL } });
  ok(lg.status === 200 && lg.json.need_email_otp === true, '١٤) طلب دخول بكود على الإيميل', lg.status + ' ' + JSON.stringify(lg.json || {}).slice(0, 140));
  const dzo2 = cookieOf(lg, 'dzo');
  ok(!!dzo2, '١٥) كود الدخول مربوط بمحاولته', dzo2);
  const code2 = lastCode(EMAIL);
  const lgBad = await call('POST', '/api/login/email/verify', { body: { email: EMAIL, code: '111111' }, cookie: dzo2 });
  ok(lgBad.status === 401, '١٦) كود دخول غلط = ٤٠١', lgBad.status);
  const lgOk = await call('POST', '/api/login/email/verify', { body: { email: EMAIL, code: code2 }, cookie: dzo2 });
  ok(lgOk.status === 200 && !!(cookieOf(lgOk, 'csid') || cookieOf(lgOk, 'sid')), '١٧) كود الدخول الصح بيفتح جلسة بدون باسورد', lgOk.status + ' ' + JSON.stringify(lgOk.json || {}).slice(0, 100));
  const aud2 = row("SELECT * FROM audit WHERE action='login_email_ok' ORDER BY id DESC LIMIT 1");
  ok(!!aud2, '١٨) الدخول بكود الإيميل متسجل في التدقيق', !!aud2);

  // ---------- ٥) إيميل غلط الصيغة ----------
  const bad = await call('POST', '/api/login/email', { body: { email: 'not-an-email' } });
  ok(bad.status === 400, '١٩) إيميل مش صحيح = ٤٠٠', bad.status + ' ' + JSON.stringify(bad.json || {}).slice(0, 100));

  // ---------- ٦) رد عام واحد: إيميل مش مسجل ما بيسربش ----------
  const unknown = await call('POST', '/api/login/email', { body: { email: 'nobody-vr03@example.test' } });
  ok(unknown.status === 200 && unknown.json.need_email_otp === true, '٢٠) إيميل مش مسجل بيرد نفس الرد العام (مفيش تسريب وجود حساب)', unknown.status + ' ' + JSON.stringify(unknown.json || {}).slice(0, 120));
} catch (e) {
  fail++; console.log('✗ استثناء غير متوقع — ' + (e && e.stack || e));
}
try { server.close(); } catch (e) { }
console.log('\nUJ-VR-03: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
})();
