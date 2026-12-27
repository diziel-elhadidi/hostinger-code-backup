'use strict';
// ============================================================================
// STAFF-ROUTES-REGRESSED — الستة اللي في البند بترجع «الصفحة غير موجودة»،
// وبلوك STAFF-ROUTES اللي كان بيتعامل معاهم/مع غيرهم اتشال في دمج.
//
// التيست بيشغّل التطبيق الحقيقي: نفس `public/app.js` اللي السيرفر بيقدّمه،
// في DOM حقيقي (jsdom)، على سيرفر الهارنس نفسه (كل نداءات /api بتروح ليه).
//
//   الجزء أ — الستة بتوع البند (#/pay · #/account · #/order · #/shipment · #/pod · #/trips):
//     على 6466f44b بيعرضوا «الصفحة غير موجودة». (ده العيب نفسه — بيتقاس ويطبع.)
//   الجزء ب — الانحدار: المفاتيح اللي بلوك DZ-STAFF-ROUTES/EXT_SCREENS كان بيغطيها
//     (changelog · price-policy · mgrdesk · twofaadmin · library · dashapp · testsite)
//     بقت «الصفحة غير موجودة» بعد الدمج. الجزء ده بيفشل على 6466f44b وبينجح على 73128719
//     (أول أب للدمج f9676729، البلوك موجود فيه).
//
// التشغيل: DZ_ENVGUARD_CI=1 node test/staff-routes-regressed.route.test.cjs
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('staff-routes-regressed');
const { JSDOM, VirtualConsole } = require('jsdom');
const CODE = 'STAFF-ROUTES-REGRESSED';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); }
};
process.on('unhandledRejection', () => { });

const SIX = ['pay', 'account', 'order', 'shipment', 'pod', 'trips'];
const DROPPED = ['changelog', 'price-policy', 'mgrdesk', 'twofaadmin', 'library', 'dashapp', 'testsite'];
const NOT_FOUND = 'الصفحة غير موجودة';

(async () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const uid = H.user('sr_admin', 'admin', {});
  const cookie = H.sess(uid);
  const bridge = async (u, o) => {
    o = o || {};
    const url = String(u).startsWith('/api') ? String(u).slice(4) : String(u);
    let body; try { body = o.body ? JSON.parse(o.body) : undefined; } catch (e) { body = undefined; }
    const r = await H.call(o.method || 'GET', '/api' + url, { cookie, body, headers: o.headers });
    return { ok: r.status < 400, status: r.status, headers: { get: () => 'application/json' }, json: async () => r.json, text: async () => r.body };
  };
  const vc = new VirtualConsole(); vc.on('jsdomError', () => { });
  const dom = new JSDOM('<!doctype html><html dir="rtl"><body><div id="app"><div class="side"></div><div class="mtop"></div><main id="main"></main></div></body></html>',
    { url: 'https://dashboard.diziel.app/staff/#/dashboard', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  w.fetch = bridge;
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  w.addEventListener('error', () => { });
  try { w.eval(SRC + '\nwindow.__route = route; window.__S = S;'); } catch (e) { ok(false, 'app.js اتحمّل ونفّذ', e && e.message); }

  let booted = false;
  for (let i = 0; i < 60 && !booted; i++) { await new Promise((r) => setTimeout(r, 250)); booted = !!(w.__S && w.__S.meta && w.__S.meta.user); }
  ok(booted, 'التطبيق عمل إقلاع كامل ضد السيرفر الحقيقي (S.meta موجود)', booted ? '' : 'boot ماخلصش');

  const go = async (k) => {
    try { w.history.replaceState(null, '', '#/' + k); await w.__route(); } catch (e) { /* الراوتر بيبلع الأخطاء أحيانًا */ }
    await new Promise((r) => setTimeout(r, 400));
    return String(w.document.body.textContent || '').replace(/\s+/g, ' ');
  };

  const dash = await go('dashboard');
  ok(!dash.includes(NOT_FOUND), 'ضبط (control): #/dashboard بيفتح شاشة عادية مش «الصفحة غير موجودة»', dash.slice(0, 80));

  // الجزء أ — الستة بتوع البند
  const sixRes = {};
  for (const k of SIX) sixRes[k] = (await go(k)).includes(NOT_FOUND);
  for (const k of SIX) ok(sixRes[k], 'أ) #/' + k + ' بيعرض «الصفحة غير موجودة» على الشجرة دي', sixRes[k] ? '' : 'مش ٤٠٤');

  // الجزء ب — الانحدار: مفاتيح البلوك اللي اتشال
  const dropRes = {};
  for (const k of DROPPED) dropRes[k] = (await go(k)).includes(NOT_FOUND);
  for (const k of DROPPED) ok(!dropRes[k], 'ب) #/' + k + ' مش «الصفحة غير موجودة» (كان ليه معالج في بلوك DZ-STAFF-ROUTES)', dropRes[k] ? '٤٠٤ — البلوك مش موجود' : '');

  try { H.server.close(); } catch (e) { }
  console.log('\nRESULT ' + CODE + ': ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
