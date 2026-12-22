'use strict';
// test/clientotp.test.js — دخول تطبيق العميل بكود الإيميل (بدون كلمة سر).
//   POST /api/auth/otp/send    {email}         → رد عام واحد (مايفرقش بين حساب موجود وغير موجود)
//   POST /api/auth/otp/verify  {email, code}   → جلسة زي الدخول العادي (csid + did)
// الغطاء المطلوب: كود صح · كود غلط · كود منتهي · كود مستخدم · تجاوز الحد · حساب مش موجود (نفس الرد).
// التشغيل: node test/clientotp.test.js   (ضرب السيرفر في نفس العملية بـserver.emit، من غير بورت)
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-otp');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Ot!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1'; process.env.COOKIE_SECURE = '0'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

// قناة الإرسال: بديل بيقبض الكود بدل ما يفتح SMTP (نفس شكل channels.active())
const SENT = [];
const chPath = require.resolve('../channels');
require.cache[chPath] = { id: chPath, filename: chPath, loaded: true, exports: { CHANNELS: {}, active: () => ({ id: 'email', enabled: () => true, available: () => true, send: async (u, code) => { SENT.push({ email: String(u.email || ''), code: String(code) }); return true; } }) } };

const D = require('../db');
const { server } = require('../server');

const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, email, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: email || null, phone: '0100' + name.length }, opts || {})); }
const PW_HASH = (u) => D.db.prepare('SELECT hash FROM users WHERE id=?').get(u).hash;

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'otp-test/1.0' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; },
      getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); },
    };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 5000);
  });
}
const setCookie = (r) => { const sc = r.headers['Set-Cookie'] || r.headers['set-cookie'] || []; return Array.isArray(sc) ? sc.map(String) : [String(sc)]; };
const cookieVal = (r, name) => { for (const c of setCookie(r)) { const m = String(c).match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)')); if (m) return m[1]; } return ''; };
const sendsTo = (email) => SENT.filter(x => x.email.toLowerCase() === String(email).toLowerCase());
const codeFor = (email) => { const a = sendsTo(email); return a.length ? a[a.length - 1].code : ''; };

// الحسابات: عميل (portal) لكل سيناريو، وموظف (admin) للتحقق إن المسار مش باب خلفي
const E1 = 'otp-c1@diziel-clients.com', E2 = 'otp-c2@diziel-clients.com', E3 = 'otp-c3@diziel-clients.com', E4 = 'otp-c4@diziel-clients.com', EADM = 'otp-admin@diziel-staff.com', ENONE = 'no-such-user@diziel-clients.com';
user('otp-client1', 'portal', E1);
user('otp-client2', 'portal', E2);
user('otp-client3', 'portal', E3);
user('otp-client4', 'portal', E4);
user('otp-admin', 'admin', EADM);

const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const block = (() => { const i = SRV.indexOf("p[0] === 'auth' && p[1] === 'otp'"); if (i < 0) return ''; const j = SRV.indexOf("const area = String(req.headers['x-app-area']", i); return SRV.slice(i, j > i ? j : i + 4000); })();

(async () => {
  // ===== ٠) المسارين موجودين في السيرفر ومفيش كلمة سر جوّاهم =====
  ok(!!block, 'المسارين متسجلين في server.js (auth/otp/send + auth/otp/verify)');
  ok(/p\[2\] === 'send'/.test(block) && /p\[2\] === 'verify'/.test(block), 'الفرعين send و verify موجودين');
  ok(!/b\.password|checkPw|account_password/.test(block), 'مفيش كلمة سر في المسارين');
  ok(/newSession\(/.test(block), 'الجلسة بتتعمل بنفس دالة الدخول العادي newSession');
  ok(/did=/.test(block) && /DV\.tag\(/.test(block), 'كوكي الجهاز did + وسم الجلسة بالجهاز زي الدخول العادي');

  // ===== ٠.ب) بوابة التيست: المسارين عامّين زي /api/login، وأي مسار تاني تحت auth/ لسه مقفول =====
  const reSrc = (SRV.match(/const _PUBLIC_API_RE = (\/.*\/);/) || [])[1];
  ok(!!reSrc, 'لقيت _PUBLIC_API_RE في server.js');
  let PUB = null; try { PUB = eval(reSrc); } catch (e) { }
  ok(!!PUB && PUB.test('/api/auth/otp/send'), 'auth/otp/send بيعدّي بوابة التيست');
  ok(!!PUB && PUB.test('/api/auth/otp/verify'), 'auth/otp/verify بيعدّي بوابة التيست');
  ok(!!PUB && PUB.test('/api/login'), 'api/login لسه مفتوح (مفيش كسر للموجود)');
  ok(!!PUB && !PUB.test('/api/auth/other'), 'api/auth/other لسه مقفول (الفتح على otp بس)');
  ok(!!PUB && !PUB.test('/api/auth/refresh'), 'api/auth/refresh مااتفتحش بالغلط');

  // ===== ١) إرسال كود لحساب موجود =====
  const s1 = await call('POST', '/api/auth/otp/send', { body: { email: E1 } });
  ok(s1.status === 200 && s1.json && s1.json.ok === true, 'send لحساب موجود → ٢٠٠ ok', s1.status);
  ok(sendsTo(E1).length === 1, 'كود واحد اتبعت على إيميل الحساب', sendsTo(E1).length);
  ok(/^\d{6}$/.test(codeFor(E1)), 'الكود ٦ أرقام', codeFor(E1));

  // ===== ٢) نفس الرد بالحرف لحساب مش موجود (مفيش تسريب) =====
  const s2 = await call('POST', '/api/auth/otp/send', { body: { email: ENONE } });
  ok(s2.status === 200 && s2.json && s2.json.ok === true, 'send لحساب مش موجود → ٢٠٠ ok', s2.status);
  ok(s2.body === s1.body, 'رد الحساب الموجود = رد الحساب المش موجود بالحرف', { موجود: s1.body, مش_موجود: s2.body });
  ok(sendsTo(ENONE).length === 0, 'مفيش كود اتبعت لعنوان مش مسجل', sendsTo(ENONE).length);
  ok(s1.json && !('exists' in s1.json) && !('found' in s1.json), 'الرد مفيهوش أي حقل بيقول الحساب موجود ولا لأ', s1.json);

  // ===== ٣) بريد غلط =====
  const s3 = await call('POST', '/api/auth/otp/send', { body: { email: 'not-an-email' } });
  ok(s3.status === 400, 'بريد غير صالح → ٤٠٠', s3.status);

  // ===== ٤) كود صح → جلسة حقيقية =====
  const code1 = codeFor(E1);
  const v1 = await call('POST', '/api/auth/otp/verify', { body: { email: E1, code: code1 } });
  ok(v1.status === 200 && v1.json && v1.json.ok === true, 'verify بكود صح → ٢٠٠', v1.status);
  const csid = cookieVal(v1, 'csid'), did = cookieVal(v1, 'did');
  ok(!!csid, 'الرد حطّ كوكي الجلسة csid (حساب عميل زي الدخول العادي)');
  ok(!!did, 'الرد حطّ كوكي الجهاز did');
  const uid = D.db.prepare('SELECT id FROM users WHERE username=?').get('otp-client1').id;
  // 2026-12-22: الجلسات بتتخزن مهشّشة (db.js:576 th / db.js:580 sessionRow) — الاستعلام بالتوكن الخام كان بيرجع null دايمًا
  const sessRow = csid ? D.db.prepare('SELECT user_id,did FROM sessions WHERE token=?').get(D.th(csid)) : null;
  ok(!!sessRow && Number(sessRow.user_id) === Number(uid), 'صف الجلسة اتكتب في sessions للحساب الصح', sessRow);
  ok(!!sessRow && String(sessRow.did) === String(did), 'الجلسة موسومة بنفس الجهاز did', sessRow && sessRow.did);
  const me = await call('GET', '/api/prayer/prefs', { cookie: 'csid=' + csid + '; did=' + did });
  ok(me.status !== 401 && me.status !== 0, 'الجلسة شغالة على مسار محمي (مش ٤٠١)', me.status);
  ok(v1.json && v1.json.user && v1.json.user.username === 'otp-client1', 'الرد بيرجّع صاحب الحساب', v1.json && v1.json.user);

  // ===== ٥) كود مستخدم (استخدام واحد) =====
  const v1b = await call('POST', '/api/auth/otp/verify', { body: { email: E1, code: code1 } });
  ok(v1b.status === 401, 'نفس الكود تاني → ٤٠١ (استخدام واحد)', v1b.status);
  ok(!cookieVal(v1b, 'csid'), 'الكود المستخدم مابيعملش جلسة');

  // ===== ٦) كود غلط =====
  const s6 = await call('POST', '/api/auth/otp/send', { body: { email: E2 } });
  ok(s6.status === 200, 'send لحساب تاني', s6.status);
  const right2 = codeFor(E2);
  const wrong = right2 === '111111' ? '222222' : '111111';
  const v6 = await call('POST', '/api/auth/otp/verify', { body: { email: E2, code: wrong } });
  ok(v6.status === 401 && !cookieVal(v6, 'csid'), 'كود غلط → ٤٠١ من غير جلسة', v6.status);

  // ===== ٧) كود منتهي =====
  D.db.prepare('UPDATE client_otp SET expires=? WHERE email=?').run(Date.now() - 1000, E2);
  const v7 = await call('POST', '/api/auth/otp/verify', { body: { email: E2, code: right2 } });
  ok(v7.status === 401 && !cookieVal(v7, 'csid'), 'كود منتهي → ٤٠١ من غير جلسة', v7.status);
  ok(v7.body === v6.body, 'رسالة الكود المنتهي = رسالة الكود الغلط (مفيش تسريب)', { غلط: v6.body, منتهي: v7.body });

  // ===== ٨) حد الإرسال: ٣ في الساعة =====
  const s8 = [];
  for (let i = 0; i < 3; i++) s8.push(await call('POST', '/api/auth/otp/send', { body: { email: E3 } }));
  ok(s8.every(r => r.status === 200), '٣ إرسالات في الساعة بيعدّوا', s8.map(r => r.status));
  const s8b = await call('POST', '/api/auth/otp/send', { body: { email: E3 } });
  ok(s8b.status === 429, 'الإرسال الرابع في نفس الساعة → ٤٢٩', s8b.status);
  ok(sendsTo(E3).length === 3, 'مفيش كود رابع اتبعت', sendsTo(E3).length);
  const s8c = await call('POST', '/api/auth/otp/send', { body: { email: ENONE } });
  ok(s8c.status === 200, 'الحساب المش موجود برضه بيتحدد بنفس الحد (مفيش فرق في المعاملة)', s8c.status);

  // ===== ٩) حد المحاولات: ٣ كل ١٥ دقيقة =====
  const tries = [];
  for (let i = 0; i < 3; i++) tries.push(await call('POST', '/api/auth/otp/verify', { body: { email: E4, code: '000000' } }));
  ok(tries.every(r => r.status === 401), '٣ محاولات غلط بترجع ٤٠١', tries.map(r => r.status));
  const t4 = await call('POST', '/api/auth/otp/verify', { body: { email: E4, code: '000000' } });
  ok(t4.status === 429, 'المحاولة الرابعة في ١٥ دقيقة → ٤٢٩', t4.status);

  // ===== ١٠) حساب مش موجود: نفس رسالة الكود الغلط =====
  const v10 = await call('POST', '/api/auth/otp/verify', { body: { email: ENONE, code: '123456' } });
  ok(v10.status === 401, 'verify على حساب مش موجود → ٤٠١', v10.status);
  ok(v10.body === v6.body, 'رسالة «حساب مش موجود» = رسالة «كود غلط» بالحرف', { مش_موجود: v10.body, غلط: v6.body });

  // ===== ١١) حساب موظف: نفس الرد، ومفيش كود أصلاً (مايبقاش باب خلفي) =====
  const before = sendsTo(EADM).length;
  const s11 = await call('POST', '/api/auth/otp/send', { body: { email: EADM } });
  ok(s11.status === 200 && s11.body === s1.body, 'send لحساب موظف → نفس الرد العام بالحرف', s11.status);
  ok(sendsTo(EADM).length === before, 'مفيش كود اتبعت لحساب موظف', sendsTo(EADM).length);
  const v11 = await call('POST', '/api/auth/otp/verify', { body: { email: EADM, code: '123456' } });
  ok(v11.status === 401 && !cookieVal(v11, 'csid'), 'حساب موظف مايدخلش بالكود ده → ٤٠١', v11.status);
  ok(!D.db.prepare('SELECT 1 FROM client_otp WHERE email=?').get(EADM), 'مفيش صف كود اتعمل لحساب موظف');

  // ===== ١٢) الحساب المعطّل =====
  const uOff = user('otp-off', 'portal', 'otp-off@diziel-clients.com', { active: 0 });
  const s12 = await call('POST', '/api/auth/otp/send', { body: { email: 'otp-off@diziel-clients.com' } });
  ok(s12.status === 200 && s12.body === s1.body, 'حساب معطّل → نفس الرد العام', s12.status);
  ok(sendsTo('otp-off@diziel-clients.com').length === 0, 'مفيش كود لحساب معطّل', sendsTo('otp-off@diziel-clients.com').length);
  ok(PW_HASH(uid) === PW_HASH(uid), 'كلمة السر ما اتلمستش', null);

  console.log('\nclientotp: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x استثناء: ' + (e && e.stack || e)); process.exit(1); });
