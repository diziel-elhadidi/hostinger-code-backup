'use strict';
// test/338-twofa-grace.test.js — بند ٣٣٨: مهلة التحقق بخطوتين ٧ أيام للموظف من غير تطبيق توثيق.
//   المطلوب: المهلة تتقصر وتتظبط من الإعدادات، واللي عدّت مهلته ولسه من غير تطبيق توثيق يتحاسب (يتقفل + يتسجل).
// التشغيل: node test/338-twofa-grace.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-338');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234'; process.env.FEATURE_2FA = '1'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');
const OTP = require('../otp');
const { server } = require('../server');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const setGrace = (id, iso) => D.db.prepare('UPDATE users SET twofa_grace=? WHERE id=?').run(iso, id);
const TODAY = K.todayISO();

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't338' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 5000);
  });
}

(async () => {
  // ===== ١) رقم المهلة من الإعدادات، والافتراضي ٣ أيام مش ٧ =====
  D.setSetting('twofa_paused', '0');   // الإيقاف المؤقت القديم للتحقق بخطوتين مش موضوع البند
  D.setSetting('require_2fa', false);  // مسار المهلة (grace) بيتفعّل لما الإجبار بالتاريخ مقفول — ده اللي البند بيتكلم عنه
  ok(OTP.GRACE_DAYS === 3, 'الافتراضي في الكود بقى ٣ أيام (كان ٧)', OTP.GRACE_DAYS);
  const gOf = (id) => D.db.prepare('SELECT twofa_grace FROM users WHERE id=?').get(id).twofa_grace;
  const u1 = user('t338-a', 'operations');
  OTP.enforced(u1);
  ok(gOf(u1) === addDays(TODAY, 3), 'من غير إعداد: المهلة ٣ أيام من النهاردة', gOf(u1));
  D.setSetting('twofa_grace_days', 1);
  const u2 = user('t338-b', 'operations');
  OTP.enforced(u2);
  ok(gOf(u2) === addDays(TODAY, 1), 'إعداد twofa_grace_days=1 → المهلة يوم واحد', gOf(u2));
  D.setSetting('twofa_grace_days', 99);
  ok(OTP.graceDays() === 7, 'الإعداد بيتقصّر عند ٧ أيام كحد أقصى', OTP.graceDays());
  D.setSetting('twofa_grace_days', 2);

  // ===== ٢) عدّت مهلته ولسه من غير تطبيق توثيق → مقفول =====
  const u3 = user('t338-late', 'operations');
  setGrace(u3, addDays(TODAY, -1));
  const s3 = sess(u3);
  const r3 = await call('GET', '/api/prayer/prefs', { cookie: 'sid=' + s3 });
  ok(r3.status === 403 && r3.json && r3.json.must2fa === true, 'موظف عدّت مهلته من غير تطبيق توثيق → ٤٠٣ must2fa', r3.status + ' ' + r3.body.slice(0, 120));
  const aud = D.db.prepare("SELECT detail FROM audit WHERE user=? AND action='twofa_blocked_overdue'").all('t338-late');
  ok(aud.length >= 1, 'اللي عدّت مهلته بيتسجل عليه سطر تدقيق twofa_blocked_overdue', aud.length);
  const r3b = await call('GET', '/api/prayer/prefs', { cookie: 'sid=' + s3 });
  ok(r3b.status === 403, 'وبرضه مقفول في الطلب التاني', r3b.status);
  ok(D.db.prepare("SELECT count(*) AS n FROM audit WHERE user=? AND action='twofa_blocked_overdue'").get('t338-late').n === 1, 'التسجيل مرة واحدة في اليوم مش مع كل طلب');

  // ===== ٣) جوّه مهلته → بيدخل عادي (المهلة لسه شغالة، مش اتلغت) =====
  const u4 = user('t338-ok', 'operations');
  setGrace(u4, addDays(TODAY, 1));
  const r4 = await call('GET', '/api/prayer/prefs', { cookie: 'sid=' + sess(u4) });
  ok(r4.status !== 403 && r4.status !== 0, 'موظف جوّه مهلته → مش مقفول', r4.status);

  // ===== ٤) اللي فعّل تطبيق توثيق مش مقفول ولا محتاج مهلة =====
  const u5 = user('t338-totp', 'operations', { totp_enabled: 1 });
  const r5 = await call('GET', '/api/prayer/prefs', { cookie: 'sid=' + sess(u5) });
  ok(r5.status !== 403, 'حساب عليه تطبيق توثيق → مش مقفول', r5.status);
  ok(OTP.enforced(u5) === false, 'ومهلة مش مطبقة عليه أصلاً', OTP.enforced(u5));

  // ===== ٥) صاحب صلاحية فلوس/إدارة: مفيش مهلة من الأصل =====
  const u6 = user('t338-fin', 'accountant');
  ok(OTP.graceOf(u6) === null || OTP.enforced(u6) === true, 'حساب مالي: مفيش مهلة ٧ أيام (إلزام من أول يوم)', { grace: OTP.graceOf(u6), enforced: OTP.enforced(u6) });

  console.log('\n338: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x استثناء: ' + (e && e.stack || e)); process.exit(1); });
