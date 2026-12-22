'use strict';
// ============================================================================
// UJ-ORG-5.2 — النطاق إجباري على كل موظف
//   node test/uj-org-5-2.test.js
//
// العيب اللي بيتقفل: كيان الموظفين في meta.js كان فيه اسم/وظيفة/تليفون/حالة وبس — مفيش أي حقل
// «نطاق» إجباري، فممكن موظف يتسجل من غير ما يبقى واضح شغله في أي نطاق.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org52');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Org52!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-org52' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.4' }; req.destroy = () => { };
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

const adminId = user('t52-admin', 'admin');
const tok = sess(adminId);

(async () => {
  await t('حقل النطاق موجود في كيان الموظفين وموسوم إجباري', () => {
    const M = require('../meta');
    const f = (M.entities.employees.fields || []).find((x) => x.k === 'scope');
    ok(!!f, 'مفيش حقل scope في كيان الموظفين');
    ok(f.req === true || f.reqNew === true, 'الحقل مش إجباري');
  });

  await t('موظف من غير نطاق بيترفض ٤٠٠', async () => {
    const r = await call('POST', '/api/employees', { cookie: 'sid=' + tok, body: { name: 'موظف بلا نطاق', role: 'أوبريشن' } });
    ok(r.status === 400, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const n = D.db.prepare("SELECT COUNT(*) c FROM employees WHERE name='موظف بلا نطاق'").get().c;
    ok(+n === 0, 'الموظف اتسجل رغم إنه من غير نطاق');
  });

  await t('موظف بنطاق بيتسجل والنطاق بيتحفظ', async () => {
    const r = await call('POST', '/api/employees', { cookie: 'sid=' + tok, body: { name: 'موظف بنطاق', role: 'أوبريشن', scope: 'مشاريع محددة' } });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const row = D.db.prepare("SELECT * FROM employees WHERE name='موظف بنطاق'").get();
    ok(!!row, 'الموظف ماتسجلش');
    ok(String(row.scope || '') === 'مشاريع محددة', 'النطاق المحفوظ: ' + (row && row.scope));
  });

  console.log('\nuj-org-5-2: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
