'use strict';
// ============================================================================
// INFRA-DASHAPP-MISSING — ملف dash-app.js الناقص لشاشة «سجل البنود» (/dashboard)
//   node test/infra-dash-app.test.js
//
// البند: private/dash.html بيحمّل /dash-app.js ومفيش ملف ولا راوت، فالصفحة كانت هيكل
// فاضي. التيست بيقرا الملف الحقيقي وينفّذه في vm بسطح متصفح مزيّف (window/document/fetch)
// ويتأكد إنه بيربط نفسه بـwindow.DZ_DASH وبيتصل براوتات الداشبورد الحقيقية.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'public', 'dash-app.js');
const SRC = fs.readFileSync(FILE, 'utf8');

function mkEl(id) {
  const el = {
    id: id || '', children: [], style: {}, attrs: {}, textContent: '', innerHTML: '',
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    addEventListener() { }, removeEventListener() { }, remove() { },
    querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } },
    focus() { }, click() { },
  };
  return el;
}

function run(extraWin) {
  const calls = [];
  const els = {};
  const document = {
    readyState: 'complete',
    documentElement: mkEl('html'),
    body: mkEl('body'),
    getElementById(id) { if (!els[id]) els[id] = mkEl(id); return els[id]; },
    createElement(tag) { return mkEl(''); },
    createTextNode(txt) { return { nodeValue: String(txt), textContent: String(txt) }; },
    addEventListener() { }, removeEventListener() { },
    querySelector() { return null; }, querySelectorAll() { return []; },
  };
  const store = {};
  const win = Object.assign({
    document,
    location: { pathname: '/dashboard', search: '', hash: '' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    setTimeout: (fn) => { return 0; }, clearTimeout: () => { }, setInterval: () => 0, clearInterval: () => { },
    addEventListener() { }, confirm: () => true, alert: () => { },
    fetch(url, opts) {
      calls.push({ url: String(url), opts: opts || {} });
      const body = /summary/.test(url)
        ? { totals: { items: 3, linked: 2, done: 1, open: 2, blocked: 0 }, sections: [], statuses: [] }
        : { items: [{ code: 'DZ-1', title: 'بند', status: 'open', section: 'عام', owner: 'محمد', updated: '2026-12-30' }], total: 1 };
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    },
    console,
  }, extraWin || {});
  win.window = win; win.globalThis = win; win.self = win;
  const ctx = vm.createContext(win);
  vm.runInContext(SRC, ctx, { filename: FILE });
  return { win, calls, document, els };
}

t('الملف موجود وبيتقرا', () => { ok(SRC.length > 500, 'الملف فاضي أو مش موجود'); });

t('بينفّذ ويعرّف window.DZ_DASH بدواله', () => {
  const { win } = run();
  ok(win.DZ_DASH && typeof win.DZ_DASH === 'object', 'DZ_DASH مش متعرّف');
  ok(typeof win.DZ_DASH.load === 'function', 'load مش دالة');
  ok(typeof win.DZ_DASH.tr === 'function', 'tr مش دالة');
  ok(win.DZ_DASH.state && typeof win.DZ_DASH.state === 'object', 'state مش موجود');
  ok(win.DZ_DASH.AR && Object.keys(win.DZ_DASH.AR).length > 5, 'كتالوج النصوص العربي فاضي');
});

t('الإقلاع بيضرب راوتات الداشبورد الحقيقية', () => {
  const { calls } = run();
  const urls = calls.map((c) => c.url);
  ok(urls.some((u) => /\/api\/dashboard\/summary/.test(u)), 'مفيش نداء لـ/api/dashboard/summary — ' + urls.join(' · '));
  ok(urls.some((u) => /\/api\/dashboard\/items/.test(u)), 'مفيش نداء لـ/api/dashboard/items — ' + urls.join(' · '));
});

t('كل نداء بيبعت هيدرز الشاشة والكوكيز', () => {
  const { calls } = run();
  const c = calls[0] || {};
  ok(c.opts && c.opts.credentials === 'same-origin', 'الكوكيز مش متبعتة');
  ok(c.opts && c.opts.headers && c.opts.headers['X-App-Area'] === 'dash', 'هيدر X-App-Area مش موجود');
});

t('مفيش innerHTML خالص في الملف (بناء العناصر بـtextContent)', () => {
  const hits = SRC.split('\n').filter((l) => /\.innerHTML\s*=/.test(l) && !/^\s*(\/\/|\*)/.test(l));
  ok(hits.length === 0, 'فيه ' + hits.length + ' سطر بيكتب innerHTML');
});

t('tr() بيرجع الترجمة من محرك الصفحة لو موجود', () => {
  const { win } = run({ dzI18nKey: (k) => (k === 'dash.kpi.items' ? 'Items' : '') });
  ok(win.DZ_DASH.tr('dash.kpi.items') === 'Items', 'محرك الترجمة ماتستخدمش');
  const { win: w2 } = run();
  ok(typeof w2.DZ_DASH.tr('dash.kpi.items') === 'string' && w2.DZ_DASH.tr('dash.kpi.items').length > 0, 'مفيش نص افتراضي');
});

t('الملف متحمّل من الصفحة اللي بتستعمله', () => {
  const holders = [];
  for (const dir of ['public', 'private']) {
    const d = path.join(ROOT, dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d)) {
      if (!/\.html$/.test(f)) continue;
      if (/dash-app\.js/.test(fs.readFileSync(path.join(d, f), 'utf8'))) holders.push(dir + '/' + f);
    }
  }
  ok(holders.length >= 1, 'مفيش صفحة بتحمّل dash-app.js');
  ok(holders.some((h) => h === 'private/dash.html'), 'صفحة /dashboard مش بتحمّله: ' + holders.join(' · '));
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
