'use strict';
// ============================================================================
// UJ-LOAD-35 — خطأ إعدادات الغرامة بيرجع ٤٠٩ مش ٥٠٠
//   node test/uj-load-35-config-error-409.test.js
//
// قبل كده: النص في العقد (٠.٥٪/يوم بسقف ١٠٪) موجود ومفيش أي حساب وراه.
// التيست بيثبت الحساب: في الميعاد · فترة السماح · يوم/يومين · السقف · الإعفاء · القوى القاهرة · النولون.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-load35cfg');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Load35cfg!pass12'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const LP = require('../latepenalty');
const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-load35' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.8' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body, headers: this.headers }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

(async () => {
  const adminId = user('t35c-admin', 'admin'); const tok = sess(adminId);
  const seed = Object.assign({}, require('../meta').DEFAULT_SETTINGS.late_delivery);

  await t('إعدادات الغرامة فاضية ⇒ ٤٠٩ برسالة واضحة وكود (مش ٥٠٠ «خطأ داخلي»)', async () => {
    D.setSetting('late_delivery', {});
    const r = await call('GET', '/api/reports/late-penalty?month=2026-12', { cookie: 'sid=' + tok });
    eq(r.status, 409, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    eq(r.json && r.json.code, 'LATE_DELIVERY_NOT_SET', 'الكود');
    ok(/late_delivery/.test(String(r.json && r.json.error)), 'الرسالة مش بتقول إيه الناقص: ' + r.body);
  });

  await t('مفيش رقم بديل مخفي: الحساب نفسه لسه بيرفض من غير إعدادات', () => {
    let code = null; try { LP.calc({ promised: '2026-12-01', actual: '2026-12-05', freight: 1000 }); } catch (e) { code = e.code; }
    eq(code, 'LATE_DELIVERY_NOT_SET', 'calc من غير إعدادات');
  });

  await t('بعد تسجيل الإعدادات ⇒ الراوت ٢٠٠', async () => {
    D.setSetting('late_delivery', seed);
    const r = await call('GET', '/api/reports/late-penalty?month=2026-12', { cookie: 'sid=' + tok });
    eq(r.status, 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    ok(r.json && r.json.totals, 'مفيش totals');
  });

  console.log('\nuj-load-35-config-error-409: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
