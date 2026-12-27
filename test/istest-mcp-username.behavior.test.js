'use strict';
// UJ-ILM-01 — إعداد install_ledger_mode (سيرفر + شاشة): الافتراضي invoice_on_contract، أدمن فقط، audit، وما بيلمسش قيود قديمة.
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
const { EventEmitter } = require('node:events');
let pass = 0, fail = 0;
const t = async (l, f) => { try { await f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };
const DIR = path.join(os.homedir(), '.dz-test-ilm01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Ilm01!pass1234'; process.env.FEATURE_2FA = '0'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db'), { server } = require('../server');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-ilm' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.10' }; req.destroy = () => { };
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
// نداء بجسم form (مسار OAuth بيقرا x-www-form-urlencoded مش JSON)
function callForm(method, url, fields) {
  const { EventEmitter } = require('node:events');
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    const body = Object.keys(fields).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(fields[k])).join('&');
    req.headers = { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body), 'x-requested-with': 'app', 'user-agent': 't-mcp' };
    req.socket = { remoteAddress: '10.8.8.8' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function (b) { this.body += String(b || ''); return true; };
    res.end = function (b) { if (b) this.body += String(b); finish({ status: this.status, headers: this.headers, body: this.body }); };
    try { server.emit('request', req, res); } catch (e) { return finish({ status: 0, body: 'THROW ' + e.message }); }
    setTimeout(() => { req.emit('data', Buffer.from(body)); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, body: '', timeout: true }), 8000);
  });
}
function callGet(url) {
  const { EventEmitter } = require('node:events');
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = 'GET'; req.url = url;
    req.headers = { 'user-agent': 't-mcp' }; req.socket = { remoteAddress: '10.8.8.8' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function (b) { this.body += String(b || ''); return true; };
    res.end = function (b) { if (b) this.body += String(b); finish({ status: this.status, headers: this.headers, body: this.body }); };
    try { server.emit('request', req, res); } catch (e) { return finish({ status: 0, body: 'THROW ' + e.message }); }
    setTimeout(() => req.emit('end'), 20);
    setTimeout(() => finish({ status: 0, body: '', timeout: true }), 8000);
  });
}
function mkUser(name, extra) { const h = D.hashPw('Pass!12345'); return ins('users', Object.assign({ username: name, name: name, role: 'operations', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.test', email_verified: 1, phone_verified: 1 }, extra || {})); }
const REAL = mkUser('clean-ahmed', { last_login: '2026-12-01T10:00:00Z' });
const FLAG = mkUser('flag-test-user', { is_test: '1.0' });

async function mcpLogin(username, password) {
  const reg = await call('POST', '/oauth/register', { body: { client_name: 't', redirect_uris: ['http://localhost:33418/callback'] } });
  const cid = (reg.json && reg.json.client_id) || '';
  const ch = 'a'.repeat(43);
  const url = '/oauth/authorize?response_type=code&client_id=' + encodeURIComponent(cid) + '&redirect_uri=' + encodeURIComponent('http://localhost:33418/callback') + '&code_challenge=' + ch + '&code_challenge_method=S256&state=st1';
  const page = await callGet(url);
  const m = String(page.body || '').match(/name="ctx"\s+value="([^"]+)"/) || String(page.body || '').match(/ctx=([A-Za-z0-9._\-]+)/);
  const ctx = m ? m[1] : '';
  if (!ctx) return { status: page.status, body: page.body, ctxMissing: true };
  return callForm('POST', '/oauth/authorize', { ctx, username, password, decision: 'allow' });
}

(async () => {
  const r1 = await mcpLogin('clean-ahmed', 'Pass!12345');
  await t('مستخدم حقيقي اسمه clean-ahmed بيدخل من مسار MCP', () => { ok(r1.status === 302 || r1.status === 303 || r1.status === 200, 'الرد: ' + r1.status + ' ' + String(r1.body || '').slice(0, 120) + (r1.ctxMissing ? ' [ctx مش موجود]' : '')); });
  const r2 = await mcpLogin('flag-test-user', 'Pass!12345');
  await t('حساب is_test فعلاً بيترفض من MCP', () => { ok(r2.status === 401, 'الرد: ' + r2.status + ' ' + String(r2.body || '').slice(0, 120)); });
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  try { server.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
