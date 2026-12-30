'use strict';
// ============================================================================
// UJ-DISP-11-2 — «حادث مروري» نوع رسمي في /api/meta
//   node test/uj-disp-11-2.test.js
// معيار القبول في الشيت: /api/meta فيه النوع بالنص «حادث مروري» (كان «حادث» بس).
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-disp112');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Disp112!pass1'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
const DG = require('../disputeguide');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-disp' }, opt.headers || {});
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

const adminId = user('t112-admin', 'admin');
const tok = sess(adminId);

(async () => {
  await t('/api/meta بيرجّع النوع بالنص «حادث مروري»', async () => {
    const r = await call('GET', '/api/meta', { cookie: 'sid=' + tok });
    ok(r.status === 200, 'الرد: ' + r.status);
    const list = ((r.json || {}).lists || {}).incident_types || [];
    ok(Array.isArray(list) && list.length, 'مفيش قايمة أنواع');
    ok(list.includes('حادث مروري'), '«حادث مروري» مش في الأنواع: ' + list.slice(0, 6).join(' · '));
  });

  await t('القايمة الافتراضية فيها النوع مرة واحدة بس (مفيش «حادث» و«حادث مروري» مع بعض)', () => {
    const M = require('../meta');
    const list = M.DEFAULT_LISTS.incident_types;
    ok(list.filter(x => String(x).includes('حادث')).length === 1, 'النوع متكرر: ' + list.filter(x => String(x).includes('حادث')).join(' · '));
  });

  await t('إجراء الحادث بيفتح من «حادث مروري» ومن الاسم القديم «حادث»', () => {
    for (const raw of ['حادث مروري', 'حادث', 'حادث خبط', 'حادث مروري على الطريق']) {
      const pb = DG.playbookFor(raw);
      ok(pb && pb.key === 'حادث', '«' + raw + '» مش بتوصل لإجراء الحادث: ' + (pb && pb.key));
      ok(pb.label === 'حادث مروري', 'عنوان الإجراء غلط: ' + pb.label);
    }
  });

  await t('قايمة محفوظة قديمة فيها «حادث» لسه بتشتغل (الإجراء بيوصل)', () => {
    D.setSetting('lists', Object.assign({}, (D.getSettings().lists || {}), { incident_types: ['حادث', 'تأخير'] }));
    const pb = DG.playbookFor('حادث');
    ok(pb && pb.key === 'حادث', 'القايمة القديمة كسرت الإجراء');
  });

  console.log('\nuj-disp-11-2: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
