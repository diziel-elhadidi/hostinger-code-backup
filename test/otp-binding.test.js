'use strict';
// كود الدخول مربوط بجهاز المحاولة: كوكي dzo (متصفح) أو نفس did (تطبيق) · ٥ دقايق · ٥ محاولات
const H = require('./_harness'); H.prepare('otpbind'); process.env.COOKIE_SECURE = '0';
const D = require('../db'), crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path');
require('../otp');   // 2026-12-17: تحميل otp قبل الجدول عشان login_otp يتعمل قبل الاختبار
const { server } = require('../server');
let code = '', mins = 0, fails = 0;
require('../channels').active = () => ({ id: 'test', available: () => true, why: () => '', send: async (u, c, m) => { code = String(c); mins = m; return true; } });
const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
(async () => {
  // 2026-12-24: الاستضافة بتمنع الاتصال على 127.0.0.1 — نفس هيلبر _loopback اللي ٨ تيستات بتستعمله.
  if (!(await require('./_loopback').available())) { console.log(require('./_loopback').skipMsg('كود الدخول otp-binding')); process.exit(2); }
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  // «جهاز»: كوكيز خاصة بيه. التطبيق بيحفظ الجلسة و did بس (api_client.dart) — عمره ما يرجّع dzo.
  const device = (app) => { const jar = {}; const d = async (url, data, drop = []) => {
    const cookie = Object.entries(jar).filter(([k]) => !drop.includes(k)).map(([k, v]) => k + '=' + v).join('; ');
    const r = await fetch(base + url, { method: data ? 'POST' : 'GET', redirect: 'manual', headers: { 'X-Requested-With': 'app', ...(app ? { 'X-App-Area': 'client' } : {}), 'Content-Type': 'application/json', cookie: H.withGate(cookie) }, body: data ? JSON.stringify(data) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (!app || /^(did|csid|sid)$/.test(kv.slice(0, i))) jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: r.status, j: await r.json().catch(() => null), headers: { 'set-cookie': r.headers.getSetCookie() } };
  }; d.jar = jar; return d; };
  const boot = device(false); await boot('/__gate');
  try { process.env.DZ_TEST_GATE_KEY = process.env.DZ_TEST_GATE_KEY || fs.readFileSync(path.join(__dirname, '..', '.testgate-token'), 'utf8').trim(); } catch (e) {}
  await H.openGate((m, url) => boot(url));
  // ٣١ ديسمبر ٢٠٢٦: البوابة اللي بتفرض كود الدخول على العميل/المتقدم بقت مربوطة بـ**twofa_login_required**
  //   (server.js:2461 — قرار محمد ٢١ ديسمبر: «كود الإيميل في الدخول مقفول»)، وportal_login_otp بقت مفتاح
  //   إضافي جوه البوابة. الفحص كان بيضبط portal_login_otp بس، فالبوابة مكنتش بتشتغل والفحوص بتفشل —
  //   مش عيب في ربط الجهاز. الاتنين مضبوطين هنا عشان الفحص يقيس اللي اسمه بيقيسه.
  D.setSetting('portal_login_otp', true); D.setSetting('twofa_login_required', true); D.setSetting('staff_login_otp', true); D.setSetting('env_name', 'test');   // staff: البوابة staff_login_otp (server.js:2460)
  const pw = 'Qa!' + crypto.randomBytes(9).toString('base64url');
  const mk = (un, role, party) => { const h = D.hashPw(pw); return Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at,email) VALUES(?,?,?,?,?,?,'{}',0,1,?,?)").run(un, un, role, h.salt, h.hash, party, D.now(), un + '@gmail.com').lastInsertRowid); };
  const PT = D.insert('parties', { name: 'عميل otp', type: 'عميل مباشر', phone: '01000000018', approval: 'معتمد' }, 'test'); const party = typeof PT === 'string' ? PT : PT.code;
  D.db.prepare("UPDATE parties SET status='نشط' WHERE code=?").run(party);
  const ids = { client: mk('qa-otp-client', 'portal', party), staff: mk('qa-otp-sales', 'sales', null), admin: mk('qa-otp-admin', 'admin', null) };
  const row = (id) => D.db.prepare('SELECT * FROM login_otp WHERE user_id=?').get(id);
  const reset = () => D.db.prepare('DELETE FROM login_otp WHERE user_id>0').run();
  const start = async (dev, un) => { reset(); code = ''; return dev('/api/login', { username: un, password: pw }); };
  const finish = (dev, un, otp, drop) => dev('/api/login', { username: un, password: pw, otp }, drop);

  for (const [role, un] of [['client', 'qa-otp-client'], ['staff', 'qa-otp-sales'], ['admin', 'qa-otp-admin']]) {
    for (const app of [true, false]) {
      if (app && role !== 'client') continue;
      const d = device(app); const s = await start(d, un); const r = await finish(d, un, code);
      ok(!!code && r.status === 200, 'دخول ' + role + ' من ' + (app ? 'التطبيق (did بس)' : 'المتصفح (dzo)') + ' = 200', [s.status, s.j && s.j.error, r.status, r.j && r.j.error]);
    }
  }
  let a = device(false); await start(a, 'qa-otp-client'); let r = await finish(a, 'qa-otp-client', code, ['dzo']);
  ok(r.status === 401, 'متصفح من غير dzo = مرفوض', r.status);
  a = device(true); await start(a, 'qa-otp-client'); let other = device(true); r = await finish(other, 'qa-otp-client', code);
  ok(r.status === 401, 'تطبيق من جهاز تاني = مرفوض', r.status);
  a = device(true); await start(a, 'qa-otp-client'); r = await finish(a, 'qa-otp-client', code, ['did']);
  ok(r.status === 401, 'من غير أي كوكي = مرفوض', r.status);
  a = device(false); await start(a, 'qa-otp-client');
  const left = row(ids.client) ? row(ids.client).expires - Date.now() : 0;
  ok(left > 4 * 60000 && left <= 5 * 60000 && mins === 5, 'الكود عمره ٥ دقايق', [Math.round(left / 1000), mins]);
  const good = code; for (let i = 0; i < 5; i++) await finish(a, 'qa-otp-client', good === '111111' ? '222222' : '111111');
  r = await finish(a, 'qa-otp-client', good); ok(r.status !== 200, 'بعد ٥ محاولات غلط الكود الصح مابيدخلش', r.status);
  // صفحة حذف الحساب (متصفح)
  const echo = path.join(process.env.DATA_DIR, 'echo.txt'); process.env.DIZIEL_OTP_ECHO_FILE = echo;
  const lastCode = () => { try { return fs.readFileSync(echo, 'utf8').trim().split(' ').pop(); } catch (e) { return ''; } };
  reset(); const w = device(false); await w('/api/account-deletion-request', { contact: 'qa-otp-client@gmail.com' }); code = lastCode();
  const no = await w('/api/account-deletion-request/verify', { contact: 'qa-otp-client@gmail.com', code }, ['dzo']);
  ok(no.status === 401, 'حذف الحساب من غير كوكي المحاولة = مرفوض', [no.status, no.j]);
  const yes = await w('/api/account-deletion-request/verify', { contact: 'qa-otp-client@gmail.com', code });
  ok(yes.status === 200, 'حذف الحساب بنفس المتصفح = 200', [code, yes.status, yes.j]);
  console.log(fails ? 'FAILED ' + fails : 'OK'); server.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
