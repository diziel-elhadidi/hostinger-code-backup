'use strict';
// ============================================================================
// test/_signupharness.js — بيشغّل showSignup الحقيقية من public/app.js في jsdom
// مع ستابات للشبكة والشاشة. مش قراءة نص: الفورم بترسم، والزرار بيتضغط فعلًا.
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');

function src() { return fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8'); }
function sliceFn(S, decl) {
  const i = S.indexOf(decl);
  if (i < 0) throw new Error('not found: ' + decl);
  let d = 0, j = i;
  for (; j < S.length; j++) { const ch = S[j]; if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j++; break; } } }
  return S.slice(i, j);
}

// بيبني فورم تسجيل جديدة في document نضيف، وبيرجّع أدوات للتحكم فيها
async function boot(opts) {
  const o = opts || {};
  const S = src();
  const code = [
    sliceFn(S, 'function h(tag, attrs, ...kids) {'),
    (S.match(/const SIGNUP_EMAIL_RE = [^\n]+/) || [''])[0],
    sliceFn(S, 'function signupPhoneNorm(v) {'),
    sliceFn(S, 'function signupProblems(v, kind, pwMin) {'),
    sliceFn(S, 'function showSignup(preset) {')
  ].join('\n');

  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div><div id="toast"></div></body></html>', { url: 'https://test.diziel.app/' });
  const document = dom.window.document, window = dom.window;
  const calls = [], toasts = [];
  let logins = 0;
  const api = async (url, opt) => {
    calls.push({ url: url, body: (opt && opt.body) || null });
    if (o.apiFail && url === 'signup') { const e = new Error(o.apiFail); e.status = 400; throw e; }
    return { ok: true };
  };
  const sb = {
    document: document, window: window,
    siteEvent: () => {}, siteEntryState: () => {}, hideSplash: () => {}, assistRemove: () => {},
    APP: '', SITE: true,
    KIND_NAMES: { client: 'عميل', supplier: 'مورد', agent: 'وكيل', driver: 'سائق' },
    SITE_KINDS: { client: 'عميل', supplier: 'مورد', agent: 'وكيل', driver: 'سائق' },
    APPS: { client: { name: 'اسم الشركة' }, supplier: { name: 'اسم المورد' }, agent: { name: 'اسم الوكيل' }, driver: { name: 'اسم السائق' } },
    AGENT_REF: { get: () => '', set: () => {} }, REF_URL: '', AG_TRACKS: ['القاهرة'],
    S: { pub: {} },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    api: api,
    dzSilent: (e) => !!(e && e.cancelled),
    toast: (m, isErr) => toasts.push([String(m), !!isErr]),
    boot: async () => {},
    mount: (node) => { document.getElementById('app').replaceChildren(node); },
    entryWrap: (n) => n, prefsBar: () => null,
    $: (s) => document.querySelector(s),
    publicInfo: async () => ({}), googleButton: () => {},
    showLogin: () => { logins++; },
    pwMinFor: () => 8, pwLabelFor: () => 'كلمة المرور *',
    tr: (x) => String(x), trf: (x, p) => String(x).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] != null ? String(p[k]) : m)),
    guard: (el, f) => f, TR_ATTR: new Set()
  };
  const names = Object.keys(sb);
  const fn = new Function(...names, code + '\nreturn { showSignup: showSignup, signupProblems: signupProblems, signupPhoneNorm: signupPhoneNorm };');
  const mod = fn(...names.map((n) => sb[n]));
  mod.showSignup('client');
  await new Promise((r) => setTimeout(r, 30));   // publicInfo().then(draw)

  const q = (sel) => document.querySelector(sel);
  const field = (k) => document.querySelector('[data-f="' + k + '"]');
  const errOf = (k) => { const f = field(k); const e = f && f.querySelector('.f-err'); return e ? String(e.textContent || '') : ''; };
  const set = (k, val) => { const el = document.querySelector('[name="' + k + '"]'); if (!el) throw new Error('no field ' + k); el.value = val; el.dispatchEvent(new window.Event('input', { bubbles: true })); return el; };
  const pick = (k, val) => { const el = document.querySelector('[name="' + k + '"][value="' + val + '"]'); if (!el) throw new Error('no radio ' + k + '=' + val); el.checked = true; el.dispatchEvent(new window.Event('change', { bubbles: true })); return el; };
  const check = (k) => { const el = document.querySelector('[name="' + k + '"]'); el.checked = true; el.dispatchEvent(new window.Event('change', { bubbles: true })); return el; };
  const submit = async () => {
    const btns = Array.from(document.querySelectorAll('button'));
    const b = btns.filter((x) => /إنشاء الحساب/.test(String(x.textContent || '')))[0];
    if (!b) throw new Error('no submit button');
    b.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));
  };
  const fill = (over) => {
    const base = Object.assign({ name: 'أحمد محمود', email: 'ahmed@example.com', phone: '01012345678', password: 'Passw0rd!x', password2: 'Passw0rd!x' }, over || {});
    for (const k of ['name', 'email', 'phone', 'password', 'password2']) { if (base[k] === null) continue; set(k, base[k]); }
    if (!document.querySelector('[name="client_class"]:checked')) pick('client_class', 'شركة');
    check('accept_terms');
  };
  return { dom, document, window, calls, toasts, get logins() { return logins; }, q, field, errOf, set, pick, check, submit, fill, mod };
}
module.exports = { boot: boot, src: src };
