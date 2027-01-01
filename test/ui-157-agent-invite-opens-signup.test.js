'use strict';
// test/ui-157-agent-invite-opens-signup.test.js — UI-157 (٣١ ديسمبر ٢٠٢٦)
//   العيب: رابط دعوة الوكيل `/driver/?agent=...` (من غير هاش) كان بيفتح شاشة الدخول بدل التسجيل.
//   الفحص: بنفتح الصفحة على نفس المسار الحقيقي `/driver/?agent=AG-1` في jsdom، بنستبدل showSignup
//   بمراقب، وبنشغّل showEntry الحقيقية — ونتأكد إنها راحت على التسجيل مش الدخول.
//   التشغيل: node test/ui-157-agent-invite-opens-signup.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

function boot(url) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  return { w, ctx, run: (c) => vm.runInContext(c, ctx) };
}

(async () => {
  const A = boot('https://dashboard.diziel.app/driver/?agent=AG-1');
  await A.run('(async () => { await new Promise((r) => setTimeout(r, 60)); })()');
  ok(A.run('APP') === 'driver', '١) الصفحة على مسار تطبيق السائق', A.run('APP'));
  ok(String(A.run('AGENT_URL') || '').length > 0, '٢) كود الوكيل اتقرا من الرابط', A.run('AGENT_URL'));
  const res = A.run(`(() => { let called = null; showSignup = (k) => { called = k; }; showLogin = () => { called = 'LOGIN'; };
    history.replaceState(null, '', '/driver/?agent=AG-1');   // نرجع لرابط الدعوة زي ما المستخدم فتحه (من غير هاش)
    try { showEntry(); } catch (e) { return { err: String(e && e.message) }; } return { called }; })()`);
  ok(res && res.called === 'driver', '٣) showEntry بتفتح التسجيل (driver) مش الدخول', JSON.stringify(res));

  const B = boot('https://dashboard.diziel.app/driver/?agent=AG-1#/signup');
  await B.run('(async () => { await new Promise((r) => setTimeout(r, 60)); })()');
  const res2 = B.run(`(() => { let called = null; showSignup = (k) => { called = k; }; showLogin = () => { called = 'LOGIN'; };
    history.replaceState(null, '', '/driver/?agent=AG-1#/signup');
    try { showEntry(); } catch (e) { return { err: String(e && e.message) }; } return { called }; })()`);
  ok(res2 && res2.called === 'driver', '٤) ولينك #/signup برضه بيفتح التسجيل', JSON.stringify(res2));
  console.log('\nUI-157: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
