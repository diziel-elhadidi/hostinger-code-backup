'use strict';
// هارنس ضغطة حقيقية على زرار الدخول: بيشيل دالة showLogin من app.js زي ما هي (نص الكود نفسه)،
// بيسطّبها في DOM حقيقي (jsdom)، بيكتب المستخدم وكلمة السر، وبيدوس الزرار فعلًا — وبعدين يشوف
// النداء اللي طلع للسيرفر. الهدف: إثبات إن الزرار بيتدوس، مش إنه متعرّف صح في الكود.
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extract(name) {
  const i = SRC.indexOf('function ' + name);
  if (i < 0) throw new Error('مش لاقي ' + name);
  const j = SRC.indexOf('{', i); let depth = 0, k = j;
  for (; k < SRC.length; k++) { if (SRC[k] === '{') depth++; else if (SRC[k] === '}') { depth--; if (!depth) break; } }
  return SRC.slice(i, k + 1);
}

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><div id="main"></div></body></html>', { url: 'https://x.test/' });
const { window } = dom; const document = window.document;
const calls = [];
const mk = (tag, props, ...kids) => {
  const e = document.createElement(tag === 'frag' ? 'div' : tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v; else if (k === 'onclick') e.onclick = v; else if (k === 'oninput' || k === 'onkeydown') e[k] = v;
    else if (k === 'style' && typeof v === 'string') e.setAttribute('style', v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(9)) { if (kid == null || kid === false) continue; e.appendChild(typeof kid === 'object' ? kid : document.createTextNode(String(kid))); }
  return e;
};
const ctx = {
  document, window, h: mk, tr: (s) => s, toast: () => { }, err: () => { },
  S: {}, SITE: false, APP: 'staff', SITE_CTX: {}, api: async (p, o) => { calls.push({ p, o }); return {}; },
  siteEvent: () => { }, siteEntryState: () => { }, assistRemove: () => { }, boot: async () => { }, dzLoginNext: () => { },
  otpCells: () => ({ value: () => '', el: mk('div') }), askCode: async () => '', askText: async () => '', askConfirm: async () => true,
  showSignup: () => { }, location: window.location, localStorage: window.localStorage, navigator: window.navigator, console,
  setTimeout, clearTimeout, Promise, JSON, String, Number, Object, Array, Math, Date, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, RegExp, Error, fetch: async () => ({ ok: true, json: async () => ({}) }),
  __dzLoginNext: () => { }, S_devCode: null,
};
// mount حقيقي: بيحط الشاشة في #app زي المنتج بالحرف
ctx.mount = (node) => { const a = document.getElementById('app'); a.replaceChildren(node); };
ctx.$ = (sel) => document.querySelector(sel);
ctx.themeApply = () => { }; ctx.hideSplash = () => { }; ctx.dz2faSoft = () => { }; ctx.sideApply = () => { };
ctx.wireLogout = () => { }; ctx.showApp = () => { }; ctx.renderShell = () => { };
// أي اسم تاني مش معرّف ⇒ دالة فاضية (الشاشة مش هتقع عشان شيم ناقص)
const proxy = new Proxy(ctx, { has: () => true, get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^(then|catch|finally)$/.test(k) ? undefined : () => { })) });
const fn = new Function('__c', 'with(__c){ ' + extract('showLogin') + '\nreturn showLogin; }');
const showLogin = fn(proxy);
showLogin();
const root = document.getElementById('app');
const inputs = [...root.querySelectorAll('input')];
const btn = [...root.querySelectorAll('button')].find((b) => /متابعة|دخول/.test(b.textContent || ''));
if (!btn) { console.error('FAILED: مفيش زرار دخول في الشاشة'); process.exit(1); }
inputs[0].value = 'staff_qa'; if (inputs[1]) inputs[1].value = 'pw-staff_qa';
btn.click();
setTimeout(() => {
  const hit = calls.find((c) => /login/.test(String(c.p)));
  if (!hit) { console.error('FAILED: الضغط على الزرار مابعتش نداء login — النداءات: ' + JSON.stringify(calls.map((c) => c.p))); process.exit(1); }
  console.log('LOGIN-CLICK PASS ' + JSON.stringify({ button: btn.textContent.trim(), call: hit.p, body_keys: Object.keys(hit.o && hit.o.body || {}) }));
  process.exit(0);
}, 300);
