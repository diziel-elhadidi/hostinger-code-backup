'use strict';
// _uiharness — هارنس واجهة: بيشغّل السيرفر الحقيقي في دريل، بيجيب /api/meta الحقيقي،
// وبعدين بيحمّل public/app.js في jsdom بنفس الردود الحقيقية. الإقلاع بيقف لوحده (مفيش hang)
// لأن كل الشبكة بترجع من السيرفر الحقيقي مش من stubs مكتوبة بالإيد.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { EventEmitter } = require('node:events');

function makeEnv(tag) {
  const DIR = path.join(os.homedir(), '.dz-uiharness-' + tag);
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
  process.env.ADMIN_PASSWORD = 'Rv!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  const stubP = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) {} };
  stubP('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stubP('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });
  return DIR;
}

function makeCaller(server) {
  return function call(method, url, body, cookie) {
    return new Promise((resolve) => {
      const req = new EventEmitter();
      req.method = method; req.url = url;
      req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'uiharness' };
      if (cookie) req.headers.cookie = cookie;
      req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => {};
      req._rb = Promise.resolve(body || {});
      let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const res = { status: 0, headers: {}, body: '', on() {}, once() {}, removeListener() {}, emit() {}, writableEnded: false,
        setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
        writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
        end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, json: j, body: this.body }); } };
      try { server.emit('request', req, res); } catch (e) { finish({ status: 0, json: null, body: String(e && e.message) }); }
    });
  };
}

function mkWindow(routeJson) {
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><div id="main"></div><div id="toast"></div></body></html>',
    { runScripts: 'outside-only', url: 'https://test.local/app/staff/#/', pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => {}; w.alert = () => {}; w.confirm = () => true; w.prompt = () => null;
  // التنقل في jsdom مش منفّذ — بنسجله بدل ما يرمي
  w.__nav = [];
  try { Object.defineProperty(w.location, 'replace', { configurable: true, value: (u) => { w.__nav.push('replace:' + u); } }); } catch (e) {}
  try { Object.defineProperty(w.location, 'assign', { configurable: true, value: (u) => { w.__nav.push('assign:' + u); } }); } catch (e) {}
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  w.fetch = (u, o) => {
    const url = String(u).replace(/^https?:\/\/[^/]+/, '');
    const method = String((o && o.method) || 'GET').toUpperCase();
    const r = routeJson(method, url);
    return Promise.resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, json: () => Promise.resolve(r.json || {}), text: () => Promise.resolve(r.body || '') });
  };
  return { dom, w };
}

// تحميل التطبيق الحقيقي من السيرفر الحقيقي: JSDOM.fromURL + fetch موصول بالسيرفر + cookie الجلسة.
// بيرجّع {dom, w} — الإقلاع بيحصل لوحده لأن كل الشبكة بترد من السيرفر.
async function loadApp(port, path, sid, opts) {
  const { JSDOM, CookieJar, VirtualConsole } = require('jsdom');
  const base = 'http://127.0.0.1:' + port;
  const jar = new CookieJar();
  await jar.setCookie('sid=' + sid, base + '/');
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => errors.push(String((e && e.message) || e).split('\n')[0]));
  const dom = await JSDOM.fromURL(base + (path || '/'), {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, cookieJar: jar, virtualConsole: vc,
    beforeParse(win) {
      win.scrollTo = () => {}; win.alert = () => {}; win.confirm = () => true; win.prompt = () => null;
      win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      win.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
      win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
      win.fetch = (u, o) => { const url = String(u).startsWith('http') ? String(u) : base + String(u); return globalThis.fetch(url, o); };
      win.__errors = errors;
    },
  });
  return { dom, w: dom.window, errors, base };
}

module.exports = { makeEnv, makeCaller, mkWindow, loadApp };
