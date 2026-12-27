'use strict';
// ============================================================================
// MERGE-LOST-CHANGES-1225 — الشاشات الأربعة اللي ضاع معالجها في الدمج
//
// الدمج f9676729 («دمج instinct/build-431-D-1225»، ٢٥ ديسمبر) خد نسخة الأب التاني من
// public/app.js، فبلوك /*DZ-STAFF-ROUTES-START*/ + EXT_SCREENS + screenVerdict اللي
// كان في الأب الأول 73128719 اختفى. النتيجة: #/changelog · #/price-policy · #/mgrdesk ·
// #/twofaadmin بقت «الصفحة غير موجودة» على 6466f44b وبعده.
//
// التيست بيشغّل التطبيق الحقيقي: نفس public/app.js اللي السيرفر بيقدّمه، في DOM حقيقي
// (jsdom)، وكل نداءات /api بتروح لسيرفر الهارنس نفسه.
//   المتوقع: يفشل على 6466f44b (٤ شاشات ٤٠٤) وينجح على 73128719.
//
// التشغيل: DZ_ENVGUARD_CI=1 node test/merge-lost-1225.routes.test.cjs
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('merge-lost-1225');
const { JSDOM, VirtualConsole } = require('jsdom');
const CODE = 'MERGE-LOST-CHANGES-1225';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); }
};
process.on('unhandledRejection', () => { });

const FOUR = ['changelog', 'price-policy', 'mgrdesk', 'twofaadmin'];
const NOT_FOUND = 'الصفحة غير موجودة';

(async () => {
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const uid = H.user('ml_admin', 'admin', {});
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
  ok(booted, 'التطبيق عمل إقلاع كامل ضد السيرفر الحقيقي', booted ? '' : 'boot ماخلصش');

  const go = async (k) => {
    try { w.history.replaceState(null, '', '#/' + k); await w.__route(); } catch (e) { }
    await new Promise((r) => setTimeout(r, 400));
    return String(w.document.body.textContent || '').replace(/\s+/g, ' ');
  };
  const dash = await go('dashboard');
  ok(!dash.includes(NOT_FOUND), 'ضبط (control): #/dashboard بيفتح شاشة عادية', dash.slice(0, 60));

  for (const k of FOUR) {
    const t = await go(k);
    ok(!t.includes(NOT_FOUND), '#/' + k + ' مش «الصفحة غير موجودة» (معالجه رجع)', t.includes(NOT_FOUND) ? '٤٠٤' : '');
  }

  try { H.server.close(); } catch (e) { }
  console.log('\nRESULT ' + CODE + ': ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
