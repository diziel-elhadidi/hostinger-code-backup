// بند SEC-FIXES (أ) — بند ٤٧٩: تعطيل الحساب/تغيير كلمة السر بيلغي كل توكناته. متحقق على برود 3c375fa7 كمان.
'use strict';
// test/479-revoke-on-disable.test.js — بند ٤٧٩: تعطيل حساب أو تغيير كلمة سره يلغي توكنات التحديث في نفس اللحظة.
//   قبل: تعطيل الحساب كان بيمسح صفوف sessions بس، وتوكن التحديث يفضل شغّال ويطلّع access token جديد.
// التشغيل: node test/479-revoke-on-disable.test.js
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-479');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Rv!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const AT = require('../authtok');
const { server } = require('../server');

D.setSetting('task_ref_guard', 'off');   // حارس المهمة المفتوحة مش موضوع البند ده

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }, opts || {})); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't479' }, opt.headers || {});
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

const admin = user('t479-admin', 'admin', { email_verified: 1 });   // 2026-12-22: الحاجز الجديد بيمنع غير المتحقق من /api/users — الفيكستشر لازم يكون متحقق (التيست عن الإلغاء مش عن التحقق)
const tokAdmin = sess(admin);
const adminPw = 'pw-t479-admin';

(async () => {
  // ===== ١) تعطيل حساب: توكن التحديث الشغّال يترفض فورًا =====
  const u1 = user('t479-off', 'operations');
  const rt1 = AT.mintRefresh(u1, 'dev-479');
  ok(!!rt1 && !!AT.rotate(rt1, 'dev-479').refresh_token, 'قبل التعطيل: توكن التحديث بيدوّر ويطلّع توكن جديد', !!rt1);
  const rt1b = AT.mintRefresh(u1, 'dev-479b');   // توكن تاني شغال (اللي هنقيس عليه بعد التعطيل)
  ok(!!rt1b, 'توكن تحديث تاني متاح للحساب');
  const r1 = await call('PUT', '/api/users/' + u1, { cookie: 'sid=' + tokAdmin, body: { active: 0, account_password: adminPw } });
  ok(r1.status === 200, 'تعطيل الحساب من شاشة المستخدمين → ٢٠٠', r1.status + ' ' + r1.body.slice(0, 120));
  ok(Number(D.db.prepare('SELECT active FROM users WHERE id=?').get(u1).active) === 0, 'الحساب بقى معطّل فعلاً');
  const after1 = AT.rotate(rt1b, 'dev-479b');
  ok(!!after1.err, 'بعد التعطيل: نفس توكن التحديث اترفض فورًا', after1);
  ok(Number(D.db.prepare('SELECT count(*) AS n FROM auth_tokens WHERE user_id=? AND revoked_at IS NULL').get(u1).n) === 0, 'مفيش توكن شغّال فاضل للحساب المعطّل');
  ok(Number(D.db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=?').get(u1).n) === 0, 'وجلساته اتقفلت كمان');

  // ===== ٢) تغيير كلمة السر: توكنات الحساب تتلغي =====
  const u2 = user('t479-pw', 'operations');
  const rt2 = AT.mintRefresh(u2, 'dev-479c');
  ok(!!rt2, 'توكن تحديث شغال للحساب التاني');
  const r2 = await call('PUT', '/api/users/' + u2, { cookie: 'sid=' + tokAdmin, body: { password: 'NewPass479!xyz12', account_password: adminPw } });
  ok(r2.status === 200, 'تغيير كلمة سر من شاشة المستخدمين → ٢٠٠', r2.status + ' ' + r2.body.slice(0, 120));
  const after2 = AT.rotate(rt2, 'dev-479c');
  ok(!!after2.err, 'بعد تغيير كلمة السر: توكن التحديث القديم اترفض', after2);
  ok(Number(D.db.prepare('SELECT count(*) AS n FROM auth_tokens WHERE user_id=? AND revoked_at IS NULL').get(u2).n) === 0, 'مفيش توكن شغّال فاضل بعد تغيير كلمة السر');

  // ===== ٣) حساب سليم مايتأثرش (مفيش إلغاء جماعي بالغلط) =====
  const u3 = user('t479-ok', 'operations');
  const rt3 = AT.mintRefresh(u3, 'dev-479d');
  ok(!!AT.rotate(rt3, 'dev-479d').refresh_token, 'الحساب السليم: توكنه لسه شغال');

  console.log('\n479: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('x استثناء: ' + (e && e.stack || e)); process.exit(1); });
