'use strict';
// ============================================================================
// UJ-ORG-6 — «من يعيّن ويعزل»
//   node test/uj-org-6.test.js
//
// البند: تعيين موظف في دور أو عزله (تعطيل الحساب) لازم يكون من الأدمن/المالك بس،
// ومحدش يقدر يعزل نفسه. التيست بيشغّل السيرفر الحقيقي (server.emit) على قاعدة دريل
// ويقرا الرد الفعلي + الصف اللي اتغيّر في قاعدة البيانات.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org6');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Org6!pass12345'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok6-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-org6' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.6' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const adminId = user('org6-admin', 'admin');
const opsId = user('org6-ops', 'operations');
const targetId = user('org6-target', 'operations');
const tokAdmin = sess(adminId);
const { server } = require('../server');   // بعد الزرع — القاعدة الحقيقية فيها الصفوف
const tokOps = sess(opsId);

(async () => {
  await t('الزرع حقيقي: الصفوف موجودة في الجداول قبل أي نداء', () => {
    for (const id of [adminId, opsId, targetId]) {
      const u = D.db.prepare('SELECT id,username,role,active FROM users WHERE id=?').get(id);
      ok(!!u, 'مستخدم ' + id + ' مش موجود في users بعد الزرع');
      ok(String(u.username).indexOf('org6-') === 0, 'اسم غلط: ' + (u && u.username));
    }
    const s1 = D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE token=?').get(tokAdmin);
    ok(Number(s1.c) === 1, 'جلسة الأدمن مش متسجلة');
  });

  await t('غير الأدمن مايقدرش يغيّر دور موظف (403)', async () => {
    const r = await call('PUT', '/api/users/' + targetId, { cookie: 'sid=' + tokOps, body: { role: 'admin' } });
    ok(r.status === 403, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 120));
    const row = D.db.prepare('SELECT role FROM users WHERE id=?').get(targetId);
    ok(row.role === 'operations', 'الدور اتغيّر فعلاً: ' + row.role);
  });

  await t('الأدمن يعيّن دور جديد (200 + الدور اتحفظ)', async () => {
    const r = await call('PUT', '/api/users/' + targetId, { cookie: 'sid=' + tokAdmin, body: { role: 'accountant', account_password: 'pw-org6-admin' } });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 120));
    const row = D.db.prepare('SELECT role FROM users WHERE id=?').get(targetId);
    ok(row.role === 'accountant', 'الدور: ' + row.role);
  });

  await t('الأدمن يعزل موظف (active=0) والحساب يتقفل', async () => {
    const r = await call('PUT', '/api/users/' + targetId, { cookie: 'sid=' + tokAdmin, body: { active: 0, account_password: 'pw-org6-admin' } });
    ok(r.status === 200, 'الرد: ' + r.status);
    const row = D.db.prepare('SELECT active FROM users WHERE id=?').get(targetId);
    ok(Number(row.active) === 0, 'active: ' + row.active);
  });

  await t('محدش يقدر يعزل نفسه', async () => {
    const r = await call('PUT', '/api/users/' + adminId, { cookie: 'sid=' + tokAdmin, body: { active: 0 } });
    ok(r.status >= 400, 'الرد: ' + r.status);
    const row = D.db.prepare('SELECT active FROM users WHERE id=?').get(adminId);
    ok(Number(row.active) === 1, 'الأدمن اتقفل: ' + row.active);
  });

  console.log('\nuj-org-6: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
