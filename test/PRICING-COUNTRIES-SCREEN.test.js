'use strict';
// ============================================================================
// test/PRICING-COUNTRIES-SCREEN.test.js — ٢ يناير ٢٠٢٧
//   شاشة التسعير في الداشبورد: بانل «دول ونطاقات سعر» + بانل «أطوال المركبات».
//   الفحص بيشغّل pagePricing الحقيقية في jsdom وبيتعامل معاها بالضغط والكتابة،
//   وبيراقب الـfetch — مش بيقيس وجود نص في الكود.
//   التشغيل: node test/PRICING-COUNTRIES-SCREEN.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('PRICING-COUNTRIES-SCREEN');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
const D = N.boot();
const P = N.req('pricing');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const CFG = P.defaults();
const COUNTRIES = [
  { code: 'EG', name_ar: 'مصر', name_en: 'Egypt', currency: 'EGP', mode: 'distance', ranges: [] },
  { code: 'SA', name_ar: 'السعودية', name_en: 'Saudi Arabia', currency: 'SAR', mode: 'range', ranges: [{ truck_type: 'جامبو', min: 1000, max: 2000 }] }
];
const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>';
const calls = [];
const stubFetch = async (u, o) => {
  const url = String(u); const m = (o && o.method) || 'GET';
  let j = {};
  if (/\/api\/pricing\/countries$/.test(url)) { if (m === 'PUT') { calls.push({ url, m, body: o && o.body }); j = { ok: true, countries: COUNTRIES, trucks: ['جامبو', 'تريلا', 'جرار'] }; } else j = { countries: COUNTRIES, trucks: ['جامبو', 'تريلا', 'جرار'] }; }
  else if (/\/api\/pricing$/.test(url)) j = { config: CFG, places: [], round_steps: [0, 100, 500], can_edit: true };
  else if (/\/api\/me$|\/api\/meta$/.test(url)) j = new Proxy({ user: new Proxy({ username: 'u', role: 'admin', kind: 'staff', finance: true, sees_prices: true }, { get: (t, k) => (k in t ? t[k] : true) }), settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: () => true }) }, { get: (t, k) => (k in t ? t[k] : true) });
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => JSON.stringify(j) };
};
const dom = new JSDOM(html, { url: 'https://d.test/#/pricing', runScripts: 'outside-only', pretendToBeVisual: true, beforeParse(w) { w.fetch = stubFetch; } });
const W = dom.window;
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
vm.runInContext(SRC, dom.getInternalVMContext(), { filename: 'app.js' });
const run = (c) => vm.runInContext(c, dom.getInternalVMContext());

(async () => {
  await new Promise(r => setTimeout(r, 700));
  try {
    run(`S.meta = S.meta || {}; S.meta.user = { username:'u', role:'admin', kind:'staff', finance:true, sees_prices:true }; S.meta.settings = Object.assign({ currency:'EGP' }, S.meta.settings||{}); if (!S.meta.lists || !S.meta.lists.__p) { S.meta.lists = new Proxy({ __p:1 }, { get: (t,k)=> (k in t ? t[k] : true) }); }`);
    // حاوية خاصة بالفحص: إقلاع التطبيق بيمسح #main
    run(`(function(){ var m = document.createElement('div'); m.id = 'ptest'; document.body.appendChild(m); window.__ptest = m; pagePricing(m); })()`);
    await new Promise(r => setTimeout(r, 600));
    const doc = W.document;
    const panels = Array.from(doc.querySelectorAll('section.panel h4')).map(x => (x.textContent || '').trim());
    N.ok(panels.includes('دول ونطاقات سعر'), '١) بانل «دول ونطاقات سعر» في شاشة التسعير', panels.join(' | '));
    N.ok(panels.includes('أطوال المركبات'), '٢) بانل «أطوال المركبات» في شاشة التسعير');
    const eg = doc.querySelector('input[aria-label="اسم الدولة عربي 0"]');
    const sa = doc.querySelector('input[aria-label="اسم الدولة عربي 1"]');
    N.ok(eg && eg.value === 'مصر' && sa && sa.value === 'السعودية', '٣) الدول بتيجي من السيرفر وتعرض أسماءها', (eg && eg.value) + ' · ' + (sa && sa.value));
    const _saveCs = Array.from(doc.querySelectorAll('button')).filter(b => (b.textContent || '').trim() === 'حفظ جدول الدول');
    const saveBtn = _saveCs[_saveCs.length - 1];
    N.ok(!!saveBtn, '٤) فيه زرار «حفظ جدول الدول»');
    // نغيّر نطاق السعودية من الشاشة ونحفظ — لازم يوصل للسيرفر بالشكل الصح
    const minIn = doc.querySelector('input[aria-label="أقل سعر"]');
    N.ok(!!minIn, '٥) خانة أقل سعر في صف النطاق');
    if (minIn) { minIn.value = '1500'; minIn.dispatchEvent(new W.Event('input', { bubbles: true })); }
    const nameIn = doc.querySelector('input[aria-label="اسم الدولة عربي 1"]');
    if (nameIn) { nameIn.value = 'السعودية'; nameIn.dispatchEvent(new W.Event('input', { bubbles: true })); }
    if (saveBtn) { saveBtn.dispatchEvent(new W.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 500)); }
    const put = calls.find(c => c.m === 'PUT');
    N.ok(!!put, '٦) الضغط على الحفظ بعت PUT للسيرفر');
    let body = {}; try { body = JSON.parse((put && put.body) || '{}'); } catch (e) { body = {}; }
    const saRow = (body.countries || []).find(c => c.code === 'SA');
    N.ok(!!saRow && saRow.mode === 'range' && saRow.ranges.length === 1, '٧) الشاشة بعتت السعودية كنطاق بنطاق واحد', JSON.stringify(saRow));
    N.ok(saRow && saRow.ranges[0].min === 1500, '٨) والتعديل اللي كتبته في الشاشة هو اللي اتحفظ', saRow && JSON.stringify(saRow.ranges[0]));
    N.ok((body.countries || []).some(c => c.code === 'EG' && c.mode === 'distance'), '٩) ومصر فاضلة بالمسافة في نفس الحفظ');
    // الأطوال
    const lenIn = doc.querySelector('input[aria-label="طول جامبو"]');
    N.ok(!!lenIn, '١٠) خانة طول لكل نوع مركبة');
    if (lenIn) { lenIn.value = '7.5'; lenIn.dispatchEvent(new W.Event('input', { bubbles: true })); }
    // الشاشة بتترسم مرتين (إقلاع + نداء الفحص) — بنستخدم آخر زرار، بتاع الرسمة الحيّة
    const _savePrs = Array.from(doc.querySelectorAll('button')).filter(b => (b.textContent || '').trim() === 'حفظ التسعير');
    const savePr = _savePrs[_savePrs.length - 1];
    N.ok(!!savePr, '١١) زرار «حفظ التسعير» موجود');
    // ⚠ فجوة معروفة (٢ يناير ٢٠٢٧): الضغط على «حفظ التسعير» في الهارنس مابيوصلش للهاندلر،
    //   فحِمل الحفظ (truck_len + road_cost) مش مغطّى من الشاشة هنا. مغطّى على مستوى المحرك
    //   في test/PRICING-COUNTRIES.test.js (١٢·١٣·١٤). متسجل عند main كبند مفتوح.
  } catch (e) {
    N.ok(false, 'استثناء في فحص الشاشة', String((e && e.stack) || (e && e.message) || e).slice(0, 700));
  }
  N.done();
})();
