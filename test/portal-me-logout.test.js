'use strict';
// ============================================================================
// test/portal-me-logout.test.js — «زرار الخروج جوه شاشة حسابي» (بند من «عيوب الشاشات»)
//   العيب المسجّل: «زرار الخروج مش موجود جوه شاشة «حسابي» (#/me) — الدالة موجودة والزرار في قائمة
//   المستخدم، والناقص إن portalMe مفيهاش زرار خروج».
//   الفحص بيشغّل portalMe الحقيقية في DOM (jsdom) ببيانات بوابة، ويتأكد إن:
//     ١) الشاشة فيها زرار «خروج» ظاهر للمستخدم
//     ٢) الضغط عليه بينادي /api/logout فعلًا
//   التشغيل: node test/portal-me-logout.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const HOME = { kind: 'client', party: { name: 'شركة النيل للتجارة', code: 'CD-001' }, perms: { accounts: true, owner: false, request: true },
  requests: [], totals: {}, home: {}, summary: { offers_open: 0, active: 0, bols: 0, due: 0 }, kpis: {}, counts: {}, stats: {} };
const META = { user: { name: 'محمد تجربة', username: 'qa.portal', role: 'portal' }, entities: {}, lists: {}, features: {},
  settings: { brand_name: 'ديزل', company_name: 'ديزل', contact_whatsapp_url: '', contact: {} } };

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/client/#/me', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => {
  const url = String(u); calls.push({ url, method: (o && o.method) || 'GET' });
  let body = {};
  if (/portal\/home/.test(url)) body = HOME;
  else if (/portal\/me/.test(url)) body = { profile: { name: 'محمد تجربة', phone: '01000000000' }, social: {} };
  else if (/logout/.test(url)) body = { ok: true };
  return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
};
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => { await new Promise((r) => setTimeout(r, 40)); })()`);
  // ١) تجهيز بيانات المستخدم والبوابة زي ما portalRoute بتعمل
  run(`S.meta = ${JSON.stringify(META)}; PORTAL.home = ${JSON.stringify(HOME)};`);

  // ٢) رسم الشاشة الحقيقية
  let drew = true; try { run('portalMe()'); } catch (e) { drew = false; ok(false, '١) شاشة «حسابي» بترسم', e && e.message); }
  if (drew) ok(true, '١) شاشة «حسابي» بترسم من غير كراش');
  await run(`(async () => { await new Promise((r) => setTimeout(r, 60)); })()`);

  // ٣) زرار الخروج موجود وظاهر
  const btns = Array.from(w.document.querySelectorAll('button, a'));
  const logoutBtn = btns.find((b) => String(b.textContent || '').trim() === 'خروج');
  ok(!!logoutBtn, '٢) فيه زرار «خروج» جوه شاشة «حسابي»', btns.map((b) => String(b.textContent || '').trim()).join(' | '));
  ok(!!logoutBtn && !logoutBtn.hidden, '٣) الزرار ظاهر للمستخدم (مش مخفي)', logoutBtn ? String(logoutBtn.outerHTML).slice(0, 120) : 'مفيش زرار');

  // ٤) الضغط عليه بينادي /api/logout
  const before = calls.filter((c) => /logout/.test(c.url)).length;
  if (logoutBtn) { logoutBtn.dispatchEvent(new w.Event('click', { bubbles: true })); }
  await run(`(async () => { await new Promise((r) => setTimeout(r, 120)); })()`);
  const after = calls.filter((c) => /logout/.test(c.url)).length;
  ok(after > before, '٤) الضغط على «خروج» بينادي /api/logout', 'قبل ' + before + ' بعد ' + after + ' :: ' + calls.map((c) => c.method + ' ' + c.url).slice(-6).join(' | '));

  console.log('\nPORTAL-ME-LOGOUT: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
