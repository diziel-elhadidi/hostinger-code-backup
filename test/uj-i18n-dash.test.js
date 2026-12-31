'use strict';
// ============================================================================
// UJ-I18N-DASH — كل نصوص شاشة /dashboard بتمر على tr() + كتالوج i18n-en
//   node test/uj-i18n-dash.test.js
//
// البند: نصوص شاشة «سجل البنود» لازم تعدّي على tr() ويكون لها ترجمة إنجليزية في
// كتالوج /i18n-en.js. التيست بينفّذ public/dash-app.js الحقيقي وpublic/i18n-en.js
// الحقيقي في vm، وبيسأل tr() نفسه عن كل مفتاح بالعربي وبالإنجليزي.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const ROOT = path.join(__dirname, '..');
const DASH = fs.readFileSync(path.join(ROOT, 'public', 'dash-app.js'), 'utf8');
const EN = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');

function mkEl() {
  return {
    children: [], style: {}, attrs: {}, textContent: '', innerHTML: '',
    appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    addEventListener() { }, remove() { }, querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() { }, remove() { }, toggle() { }, contains() { return false; } }, focus() { }, click() { },
  };
}
function boot(langPref) {
  const els = {};
  const store = { 'dz-prefs': JSON.stringify({ lang: langPref }) };
  const document = {
    readyState: 'complete', documentElement: mkEl(), body: mkEl(),
    getElementById(id) { if (!els[id]) els[id] = mkEl(); return els[id]; },
    createElement() { return mkEl(); }, createTextNode(x) { return { textContent: String(x), nodeValue: String(x) }; },
    addEventListener() { }, querySelector() { return null; }, querySelectorAll() { return []; },
  };
  const win = {
    document, location: { pathname: '/dashboard', search: '' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
    setTimeout: () => 0, clearTimeout: () => { }, addEventListener() { }, console,
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ totals: {}, items: [], total: 0 }) }),
  };
  win.window = win; win.globalThis = win;
  const ctx = vm.createContext(win);
  vm.runInContext(DASH, ctx, { filename: 'dash-app.js' });
  vm.runInContext(EN, ctx, { filename: 'i18n-en.js' });
  return win;
}

t('كتالوج i18n-en بيتحمّل وفيه مفاتيح', () => {
  const w = boot('en');
  ok(w.I18N_EN && Object.keys(w.I18N_EN).length > 1000, 'الكتالوج مش متحمّل أو فاضي');
});

t('كل مفاتيح الشاشة عدّت على tr() (مفيش نص عربي مباشر في الـAR)', () => {
  const w = boot('ar');
  const keys = Object.keys(w.DZ_DASH.AR);
  ok(keys.length >= 15, 'مفاتيح النصوص قليلة: ' + keys.length);
  for (const k of keys) ok(/^dash\./.test(k), 'مفتاح مش على شكل dash.*: ' + k);
});

t('كل نص في الشاشة له ترجمة إنجليزية فعّالة', () => {
  const w = boot('en');
  const AR = w.DZ_DASH.AR;
  const missing = [];
  for (const k of Object.keys(AR)) {
    const out = w.DZ_DASH.tr(k);
    if (out === AR[k] || out === k) missing.push(k);
    else if (!/[A-Za-z]/.test(String(out))) missing.push(k + ' (مش إنجليزي)');
  }
  ok(missing.length === 0, 'مفاتيح من غير ترجمة (' + missing.length + '): ' + missing.slice(0, 6).join(' · '));
});

t('الوضع العربي بيرجّع النص العربي زي ما هو', () => {
  const w = boot('ar');
  const k = Object.keys(w.DZ_DASH.AR)[0];
  ok(w.DZ_DASH.tr(k) === w.DZ_DASH.AR[k], 'العربي اتغيّر في وضع ar');
});

t('محرك الصفحة (dzI18nKey) بياخد الأولوية', () => {
  const w = boot('ar');
  w.dzI18nKey = (k) => (k === 'dash.kpi.items' ? 'Items' : '');
  ok(w.DZ_DASH.tr('dash.kpi.items') === 'Items', 'محرك الصفحة ماتستخدمش');
});

t('مفيش نص عربي مكتوب مباشرة في كود الشاشة بره كتالوج AR', () => {
  const lines = DASH.split('\n');
  const AR = boot('ar').DZ_DASH.AR;
  const known = new Set(Object.values(AR));
  const bad = [];
  for (const l of lines) {
    if (/^\s*(\/\/|\*|\/\*)/.test(l)) continue;                 // تعليقات
    const m = l.match(/'[^']*[\u0600-\u06FF][^']*'/g) || [];
    for (const s of m) {
      const txt = s.slice(1, -1);
      if (txt.length < 3) continue;
      if (known.has(txt)) continue;
      if (/^[\u0600-\u06FF\s().:،؛\-0-9{}%]+$/.test(txt) && txt.trim().length > 2) bad.push(txt.slice(0, 40));
    }
  }
  ok(bad.length === 0, 'نصوص عربية بره الكتالوج (' + bad.length + '): ' + bad.slice(0, 5).join(' · '));
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
