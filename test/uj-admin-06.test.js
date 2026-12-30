'use strict';
// ============================================================================
// UJ-ADMIN-06 — الأمان والأجهزة: منصات كل حساب وآخر دخول لكل منصة
//   node test/uj-admin-06.test.js
//
// العيب اللي بيتقفل: #/security كانت بتعرض sec-status بس — مفيش جدول «منصات كل حساب
// وآخر دخول لكل منصة»، ومفيش أي مصدر بيرجّع التجميع ده.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-admin06');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Adm06!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const SP = require('../secplatforms');
const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid, ua, last) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, ua, last_seen: last, created: last, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-admin06' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.3' }; req.destroy = () => { };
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

const adminId = user('t06-admin', 'admin');
const tok = sess(adminId, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', '2026-12-22 07:00');
const opId = user('t06-op', 'operations');
sess(opId, 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', '2026-12-22 06:00');
sess(opId, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', '2026-12-22 05:00');
const drvId = user('t06-drv', 'driver');

(async () => {
  await t('المنصة بتتستنتج من الـuser agent', () => {
    ok(SP.platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)') === 'iOS', 'iPhone');
    ok(SP.platformOf('Mozilla/5.0 (Linux; Android 14)') === 'Android', 'Android');
    ok(SP.platformOf('Mozilla/5.0 (Windows NT 10.0)') === 'Web', 'Windows');
  });

  await t('التجميع: صف لكل حساب × منصة', () => {
    const rows = SP.list();
    const op = rows.filter((r) => r.username === 't06-op').map((r) => r.platform).sort();
    ok(op.join(',') === 'Android,Web', 'منصات الموظف: ' + op.join(','));
    ok(rows.every((r) => r.username !== 't06-drv'), 'حساب من غير جلسات ظهر');
  });

  await t('آخر ظهور لكل منصة منفصل', () => {
    const rows = SP.list();
    const a = rows.find((r) => r.username === 't06-op' && r.platform === 'Android');
    const w = rows.find((r) => r.username === 't06-op' && r.platform === 'Web');
    ok(a && String(a.last_seen).includes('06:00'), 'آخر ظهور Android: ' + (a && a.last_seen));
    ok(w && String(w.last_seen).includes('05:00'), 'آخر ظهور Web: ' + (w && w.last_seen));
  });

  await t('المسار GET /api/sec-platforms بيرجّع الجدول للأدمن', async () => {
    const r = await call('GET', '/api/sec-platforms', { cookie: 'sid=' + tok });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 140));
    ok(Array.isArray(r.json && r.json.rows) && r.json.rows.length >= 3, 'الصفوف: ' + (r.json && r.json.rows && r.json.rows.length));
  });

  await t('غير الأدمن مابيشوفهاش', async () => {
    const t2 = sess(opId, 'Mozilla/5.0 (Linux; Android 14)', '2026-12-22 07:10');
    const r = await call('GET', '/api/sec-platforms', { cookie: 'sid=' + t2 });
    ok(r.status === 403, 'الرد: ' + r.status);
  });

  await t('شاشة #/security فيها الجدول وبتنادي المسار', () => {
    const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/api\('sec-platforms'\)/.test(app), 'الشاشة مش بتنادي المسار');
    ok(/منصات كل حساب وآخر دخول لكل منصة/.test(app), 'عنوان الجدول مش موجود');
  });

  console.log('\nuj-admin-06: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
