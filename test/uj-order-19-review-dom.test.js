'use strict';
// test/uj-order-19-review-dom.test.js — UJ-ORDER-19 (أ)+(ب): المراجعة في الشجرة وسطر الناقص بيتغيّر
//   بنشغّل buildReview() نفسها من public/app.js (مش نسخة) بـDOM مزيّف وبنقرا الشجرة اللي هتترسم.
//   مش بنشغّل الفورم كله — الفورم كله له بند لوحده (UJ-ORDER-19-FORM-HARNESS).
//   node test/uj-order-19-review-dom.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');

const el = (tag, attrs, ...kids) => {
  const e = { tag, attrs: attrs || {}, children: [], childNodes: [], style: {}, dataset: {}, _cls: new Set() };
  if (attrs && attrs.class) String(attrs.class).split(/\s+/).filter(Boolean).forEach((c) => e._cls.add(c));
  e.classList = { add: (c) => e._cls.add(c), remove: (c) => e._cls.delete(c), contains: (c) => e._cls.has(c), toggle: () => false };
  e.textContent = '';
  e.value = '';
  e.append = (...xs) => { for (const x of xs) { const n = (x && typeof x === 'object') ? x : { tag: '#text', textContent: String(x), children: [], _cls: new Set(), classList: { add() {}, contains: () => false } }; if (n.tag === '#text') e.textContent += n.textContent; n.parentNode = e; e.children.push(n); } return e; };
  e.replaceChildren = (...xs) => { e.children = []; e.textContent = ''; e.append(...xs); };
  e.addEventListener = () => {}; e.querySelector = () => null; e.querySelectorAll = () => [];
  if (kids.length) e.append(...kids);
  return e;
};
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach((c) => walk(c, out)); return out; };
const textOf = (n) => String((n && (n.textContent || (n.children || []).map(textOf).join(''))) || '');
const hasText = (root, t) => walk(root).some((n) => textOf(n).includes(t));

// ---- نستخرج buildReview من الكود نفسه ----
const i0 = APP.indexOf('const buildReview = () => {');
ok(i0 > -1, 'لقيت buildReview في public/app.js');
let depth = 0, i1 = -1;
for (let k = APP.indexOf('{', i0); k < APP.length; k++) {
  if (APP[k] === '{') depth++;
  else if (APP[k] === '}') { depth--; if (depth === 0) { i1 = k + 1; break; } }
}
ok(i1 > i0, 'استخرجت جسم buildReview كامل');
const src = APP.slice(i0, i1);

// ---- DOM مزيّف + globals ----
const reviewPane = el('div', { class: 'dz-review' });
const fields = { from_place: 'القاهرة', to_place: '', cargo: '', truck_type: '', truck_desc: '', notes: '', calc: '', pay_method: '', ins_type: '' };
const w = new Proxy(fields, { get: (t, k) => (k in t ? { value: t[k] } : el('input')) });
let miss = ['مكان التحميل'];
const G = {
  h: el, el, reviewPane, w, REQ_STEPS: ['بيانات الطلب'],
  validate: (n) => (n === 1 ? miss : []),
  cargoSel: new Set(['cement']), cargoOpts: [{ code: 'cement', name: 'أسمنت' }],
  mode: { value: 'حجز الآن' }, pdate: { value: '' }, ptime: { value: '' }, counterIn: { value: '' },
  cvIn: { value: '' }, priceState: 'accepted', priceRange: null, priceHint: null,
  road: null, distKm: () => null, fmtNum: (n) => String(n), ptReview: () => '—', mis: { from: null, to: null },
  tons: { value: '20' }, trucks: { value: '1' }, jumboSel: { value: '' }, unitSel: { value: 'طن' }, unitPriceIn: { value: '500' },
  console, JSON, Math, Number, String, Object, Array, Promise, Error, Date, RegExp, Set, Map,
};
const target = {};
G.globalThis = target;
const handler = { has: () => true, get: (t, k) => { if (k in t) return t[k]; if (k === Symbol.unscopables) return undefined; if (typeof k !== 'string') return undefined; if (k in G) return G[k]; return (...a) => el('div'); }, set: (t, k, v) => { t[k] = v; return true; } };
const ctx = vm.createContext(new Proxy(target, handler));
let ran = true;
try { vm.runInContext(src + '\n; globalThis.__build = buildReview;', ctx); } catch (e) { ran = false; console.log('  (وقع: ' + e.message + ')'); }
ok(ran && typeof target.__build === 'function', 'buildReview اشتغلت من الكود');

// ---- (أ) المراجعة في الشجرة ----
if (ran && typeof target.__build === 'function') target.__build();
ok(reviewPane.children.length > 0, 'المراجعة مليانة عناصر (مش فاضية)', reviewPane.children.length);
ok(walk(reviewPane).some((n) => n._cls && n._cls.has('dz-rv-sec')), 'أقسام المراجعة (dz-rv-sec) موجودة في الشجرة');

// ---- (ب) سطر الناقص بيتغيّر ----
ok(hasText(reviewPane, 'ناقص:'), 'سطر «ناقص: …» ظاهر لما فيه حقل ناقص');
ok(hasText(reviewPane, 'مكان التحميل'), 'السطر بيسمّي الحقل الناقص بالاسم');
miss = [];
if (ran && typeof target.__build === 'function') target.__build();
ok(hasText(reviewPane, 'كل ما نحتاجه مكتمل'), 'لما مفيش ناقص: «كل ما نحتاجه مكتمل»');
ok(!hasText(reviewPane, 'ناقص:'), 'وسطر «ناقص:» بيختفي');
miss = ['نقطة التحميل على الخريطة', 'وصف الشاحنة'];
if (ran && typeof target.__build === 'function') target.__build();
ok(hasText(reviewPane, 'نقطة التحميل على الخريطة') && hasText(reviewPane, 'وصف الشاحنة'), 'بيرصد أكتر من حقل ناقص في نفس السطر');

// ---- (ج) التوصيل والترتيب ----
ok(/if \(reviewPane\.parentNode !== paneA\) paneA\.append\(reviewPane\); buildReview\(\);/.test(APP), 'render() بتضيف المراجعة على paneA وبتحدّثها');
const appends = (APP.match(/paneA\.append\(reviewPane\)/g) || []).length;
ok(appends === 1, 'المراجعة بتتضاف في مكان واحد بس (مفيش تكرار)', appends);
const iAppend = APP.indexOf('paneA.append(reviewPane)');
const iLastSection = APP.indexOf('paneA.append(accMoney, accPay)');
ok(iAppend > iLastSection, 'المراجعة بتتضاف بعد آخر قسم في paneA — يعني آخر حاجة العميل بيشوفها');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
