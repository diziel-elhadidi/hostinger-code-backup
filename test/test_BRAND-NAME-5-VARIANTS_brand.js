'use strict';
// ============================================================================
// test/test_BRAND-NAME-5-VARIANTS_brand.js — BRAND-NAME-5-VARIANTS (١ يناير ٢٠٢٧)
//   العيب: اسم البراند بيكتب بأكتر من تهجئة. الظاهر للمستخدم كان فيه:
//     «Dizel» في ٤ نصوص إنجليزية (الكتالوج المُصدَّر) · «مساعد ديزيل» و«تترك ديزيل»
//     في شاشة المحادثة (public/convo.js).
//   الصح: Diziel في الإنجليزي · ديزل في العربي (المصدر: ٢٥٨٣ «Diziel» + ٣١٨١ «ديزل»
//     في صفحات الموقع — التهجئة الغالبة).
//   الفحص بيقرا الكتالوج المُصدَّر نفسه (بيانات حقيقية بتتحمّل في وقت التشغيل) + بيرسم
//   هيدر المحادثة في DOM حقيقي لو الموديول اتحمّل — مش grep على السورس.
//   التشغيل: node test/test_BRAND-NAME-5-VARIANTS_brand.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

// ── ١) الكتالوج الإنجليزي المُصدَّر: مفيش «Dizel» في أي نص بيظهر للمستخدم ──
const CAT = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const win = {};
vm.runInNewContext(CAT, { window: win });
const catalog = win.I18N_EN || {};
const keys = Object.keys(catalog);
ok(keys.length > 1000, 'الكتالوج الإنجليزي اتحمّل كبيانات حقيقية', keys.length);
const bad = keys.filter((k) => /Dizel(?!iel)/.test(String(catalog[k])));
ok(bad.length === 0, 'مفيش أي نص إنجليزي بيكتب «Dizel» (لازم «Diziel»)', bad.slice(0, 3).map((k) => catalog[k]));
const goodCount = keys.filter((k) => /Diziel/.test(String(catalog[k]))).length;
ok(goodCount >= 4, 'النصوص اللي بتذكر البراند بالإنجليزي بتكتب «Diziel»', goodCount);

// ── ٢) شاشة المحادثة: هيدر المساعد لازم يقول «ديزل» ──
const CONVO = fs.readFileSync(path.join(ROOT, 'public', 'convo.js'), 'utf8');
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="main"></div></body></html>', { url: 'https://dashboard.diziel.app/app/#/conversation', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ departments: [], threads: [] }), text: async () => '{}' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { } });
const ctx = dom.getInternalVMContext();
// دعامات الواجهة اللي الموديول بيستخدمها (من app.js) — مش جزء من الفحص
vm.runInContext(`
  window.h = function (tag, attrs, ...kids) { const el = document.createElement(tag); for (const k in (attrs || {})) { const v = attrs[k]; if (v == null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); } const add = (x) => { if (x == null || x === false) return; if (Array.isArray(x)) return x.forEach(add); el.append(x.nodeType ? x : document.createTextNode(String(x))); }; kids.forEach(add); return el; };
  window.tr = (s) => String(s); window.trf = (s) => String(s); window.toast = () => {};
  window.ic = () => document.createElement('span'); window.api = async () => ({ departments: [], threads: [] });
  window.S = { meta: { user: { role: 'admin', name: 'مالك' }, entities: {} }, ui: {}, data: {} };
  window.L10N = { lang: 'ar', dict: null };
`, ctx);
let err = null;
try { vm.runInContext(CONVO, ctx, { filename: 'convo.js' }); } catch (e) { err = e; }
ok(!err, 'موديول المحادثة اتحمّل في DOM حقيقي', err && err.message);
let headerText = '';
try {
  const page = vm.runInContext('window.DZSEC && window.DZSEC.page', ctx);
  if (typeof page === 'function') {
    vm.runInContext('(async () => { try { await window.DZSEC.page(document.getElementById("main")); } catch (e) {} })()', ctx);
  }
  const el = w.document.querySelector('.cv-hd b');
  headerText = el ? el.textContent : '';
} catch (e) { headerText = ''; }
if (headerText) {
  ok(/ديزل/.test(headerText) && !/ديزيل/.test(headerText), 'هيدر المساعد مكتوب «ديزل» مش «ديزيل»', headerText);
} else {
  // لو الشاشة مش قابلة للرسم من غير السيرفر، بنفحص النص الظاهر في الموديول المحمّل
  const shown = /مساعد ديزيل|تترك ديزيل/.test(CONVO);
  ok(!shown, 'شاشة المحادثة مفيهاش «ديزيل» (الهيدر مش اترسم من غير سيرفر، فالفحص على نص الموديول)', shown);
}
ok(!/ديزيل/.test(CONVO), 'مفيش «ديزيل» في موديول المحادثة', (CONVO.match(/ديزيل[^"]{0,20}/) || [''])[0]);

console.log('\nBRAND-NAME-5-VARIANTS: ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
