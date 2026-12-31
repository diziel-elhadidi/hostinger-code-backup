'use strict';
// test/client-site-signup-entry.test.js — CLIENT-SITE-NO-SIGNUP-ENTRY (٣١ ديسمبر ٢٠٢٦)
//   العيب: الموقع العام ماكانش فيه مدخل واضح لفتح حساب.
//   الفحص: بيشغّل هيدر الموقع الحقيقي (siteTop) على الرابط الرئيسي في jsdom، ويتأكد إن فيه
//   زرار «افتح حساب» بيفتح فورم التسجيل للعميل، وزرار «تسجيل الدخول» منفصل عنه.
//   التشغيل: node test/client-site-signup-entry.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url: 'https://diziel.com/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  const r = run(`(() => { let called = null; showSignup = (k) => { called = 'signup:' + k; }; showLogin = () => { called = 'login'; };
    S.pub = S.pub || {}; S.account = null;
    const host = document.createElement('div'); document.body.append(host);
    host.append(siteTop());
    const btns = [...host.querySelectorAll('button')].map((b) => b.textContent.trim());
    const signupBtn = [...host.querySelectorAll('button')].find((b) => /افتح حساب/.test(b.textContent || ''));
    const loginBtn = [...host.querySelectorAll('button')].find((b) => /تسجيل الدخول/.test(b.textContent || ''));
    if (signupBtn) signupBtn.click();
    return { btns, hasSignup: !!signupBtn, hasLogin: !!loginBtn, called }; })()`);
  ok(r && r.hasSignup === true, '١) فيه زرار «افتح حساب» في هيدر الموقع', r && JSON.stringify(r.btns));
  ok(r && r.hasLogin === true, '٢) وفيه زرار «تسجيل الدخول» منفصل', '');
  ok(r && r.called === 'signup:client', '٣) زرار «افتح حساب» بيفتح تسجيل العميل فعلًا', r && r.called);
  console.log('\nCLIENT-SITE-NO-SIGNUP-ENTRY: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
