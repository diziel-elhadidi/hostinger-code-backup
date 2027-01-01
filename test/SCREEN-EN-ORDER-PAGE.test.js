'use strict';
// ============================================================================
// test/SCREEN-EN-ORDER-PAGE.test.js — ١ يناير ٢٠٢٧
//   قرار main: «شامل ولا غير شامل» بيغيّر اللي العميل بيدفعه — لازم يظهر على صفحة الطلب،
//   ومعاه التصريح والبوليصة وإقرار العطلة اللي العميل اختارهم.
//   الحارس: صفحة الطلب الحقيقية (portalOrder) بتتركب في jsdom على رد فيه الحقول دي، وبنقرا اللي ظهر.
//   التشغيل: node test/ORDER-PAGE-SHOWS-INSURANCE.test.js
// ============================================================================
// HARNESS-DEP-GUARD (١ يناير ٢٠٢٧ — أمر main): لو اعتماد التيست مش موجود، التيست **يفشل برسالة
//   واضحة** بدل ما يكراش بـstack ويدّي «✓0 ✗0» اللي بيخفي التغطية. الكراش مش نتيجة.
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّل `npm i ' + String(mod).replace(/^\.\.\//, '') + '` أو اتأكد إن node_modules موجودة. الفحص **ماتعملش**، وده فشل مش نجاح.');
    process.exit(1);
  }
}
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = need('jsdom');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
function sliceFn(decl) {
  const i = SRC.indexOf(decl); if (i < 0) throw new Error('not found ' + decl);
  let d = 0, j = i;
  for (; j < SRC.length; j++) { const ch = SRC[j]; if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j++; break; } } }
  return SRC.slice(i, j);
}

const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://test.diziel.app/' });
const document = dom.window.document, window = dom.window;
const EN = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'), { window: window });
Object.assign(EN, window.I18N_EN || {});
const LANG = { v: 'ar' };
// HARNESS-TR-NORMALIZE: التطبيق بيطبّع المسافات قبل البحث — الهارنس كان بيدور بالخام
const tr = (s) => { const raw = String(s == null ? '' : s); const k = raw.replace(/\s+/g, ' ').trim(); if (LANG.v === 'en' && EN[k] != null) return String(EN[k]); return raw; };
// ترجمة القالب الأول زي trf الحقيقية في app.js (كانت بتستبدل بس، فالقالب بيفضل عربي)
const trf = (s, o) => tr(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? String(o[k]) : m));
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid && kid.nodeType ? kid : document.createTextNode(tr(kid))); }
  return el;
}
const flat = (x, out) => { if (x == null || x === false) return out; if (Array.isArray(x)) { x.forEach((y) => flat(y, out)); return out; } if (x.nodeType) { out.push(x); return out; } out.push(document.createTextNode(String(x))); return out; };

const ORDER = {
  code: 'ORD-2027-000085', date: '2027-01-01', state: 'بانتظار موافقة الشركة', status: 'جديد', approval: 'pending',
  from_place: 'Cairo', to_place: 'Riyadh', cargo: 'Steel', tons: 30, trucks_needed: 1, truck_type: 'تريلا',
  truck_desc: 'فرش', insurance_type: 'insured', cargo_value: 250000, currency: 'EGP', calc: 'بالوزن (طن)',
  price_basis: 'غير شامل', permit: { req: 'غير محدد' }, unload_papers: 'ورقية من العميل', det_declared: 'لا',
  pickup_mode: 'حجز الآن', children: [], market: null, pay: null
};
function render(order, lang) {
  LANG.v = lang || 'ar';
  let captured = null;   // portalOrder بتنادي portalShell من غير return — بنمسك الشاشة من الستاب
  const sb = {
    document: document, window: window, console: console, String: String, Number: Number, Object: Object, JSON: JSON,
    h: h, tr: tr, trf: trf, valEn: (x) => x, dzVal: (x) => document.createTextNode(String(x == null ? '' : x)),
    PORTAL: { home: { requests: [order], settings: {} } },
    portalShell: (route, ...nodes) => { const d = document.createElement('div'); flat(nodes, []).forEach((n) => d.append(n)); captured = d; return d; },
    api: async () => ({}), toast: () => {}, fail: () => {}, portalRoute: () => {},
    askConfirm: async () => false, askText: async () => '',
    fmtNum: (n) => String(n), fmtDate: (d) => String(d), fmtCairo: (d) => String(d),
    pMoney: (n, c) => String(n) + ' ' + String(c || 'EGP'), curOf: (c) => String(c || 'EGP'),
    coWa: () => '', waLink: () => '#', tripTitle: (r) => String((r && r.code) || ''),
    dsLine: () => null, dsOf: () => null, stepper: () => null, weatherStrip: () => null,
    truckLabelOf: () => '', bgOf: () => '', stOf: () => '', slot: () => null, accPending: () => null,
    calcBasisLabel: (c) => String(c || ''), encodeURIComponent: encodeURIComponent
  };
  const fn = new Function(...Object.keys(sb), sliceFn('function portalOrder(code) {') + '\nreturn portalOrder;')(...Object.keys(sb).map((k) => sb[k]));
  const node = fn(order.code) || captured;
  return String(node && node.textContent || '');
}



const en = render(ORDER, 'en');
const arChunks = en.match(/[\u0600-\u06FF]+/g) || [];
t('١) صفحة الطلب اترسمت بالإنجليزي', en.length > 50, en.slice(0, 100));
t('٢) مفيش ولا كلمة عربي ظاهرة على الصفحة بالإنجليزي', arChunks.length === 0, arChunks.slice(0, 12));
t('٣) «طلب» بقت Order', /Order\s*ORD-2027/.test(en), en.slice(0, 160));
t('٤) «حسبة العطلة» بقت Detention', /Detention/.test(en), en.slice(0, 400));
t('٥) «تصريح الشاحنة» بقت Truck permit', /Truck permit/.test(en), en.slice(0, 400));
t('٦) «غير محدد» بقت Not specified', /Not specified/.test(en), en.slice(0, 400));
t('٧) «البوليصة» بقت Paper copy from the client', /Paper copy from the client/.test(en), en.slice(0, 400));
t('٨) «أساس السعر» ظاهر إنجليزي', /Price basis/i.test(en), en.slice(0, 400));

const arRender = render(ORDER, 'ar');
t('٩) النسخة العربية لسه عربي (مفيش انقلاب)', /أساس السعر/.test(arRender) && /حسبة العطلة/.test(arRender), arRender.slice(0, 200));
t('١٠) القيمة المخزّنة زي ما هي في العربي', /غير محدد — ديزل تحدد/.test(arRender), arRender.slice(0, 400));

console.log('\nSCREEN-EN-ORDER-PAGE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
