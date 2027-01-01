'use strict';
// ============================================================================
// test/ORDER-PAGE-SHOWS-INSURANCE.test.js — ١ يناير ٢٠٢٧
//   الرد: {"insurance_type":"insured","cargo_value":250000} — والصفحة: «Insurance: Not set».
//   السبب: الصفحة كانت بتقرا ins_type (اسم حقل الـPOST)، والرد بيرجّع insurance_type (الكانوني في GET).
//   الحارس: صفحة الطلب الحقيقية (portalOrder) بتتركب في jsdom على الرد ده، وبنقرا اللي ظهر.
//   التشغيل: node test/ORDER-PAGE-SHOWS-INSURANCE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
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
const tr = (s) => { const k = String(s == null ? '' : s); if (LANG.v === 'en' && EN[k] != null) return String(EN[k]); return k; };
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
  code: 'ORD-2027-000083', date: '2027-01-01', state: 'بانتظار موافقة الشركة', status: 'جديد', approval: 'pending',
  from_place: 'القاهرة', to_place: 'الرياض', cargo: 'حديد', tons: 30, trucks_needed: 1, truck_type: 'تريلا',
  truck_desc: 'فرش', country: 'السعودية', customs_port: 'حالة عمار', customs_bearer: 'العميل',
  insurance_type: 'insured', cargo_value: 250000, currency: 'EGP', calc: 'بالوزن (طن)',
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

// ١) الرد الكانوني insurance_type
const ar = render(ORDER, 'ar');
t('١) الصفحة اترسمت', ar.length > 50, ar.slice(0, 120));
t('٢) التأمين بيظهر مؤمن (insurance_type=insured)', /مؤمن/.test(ar) && !/غير محدد/.test(ar.split('قيمة الشحنة')[0]), ar.slice(0, 400));
t('٣) مفيش «غير محدد» في سطر التأمين', ar.indexOf('التأمينغير محدد') < 0 && !/التأمين\s*غير محدد/.test(ar), ar.slice(0, 300));
t('٤) القيمة المعلنة ظاهرة', /250000/.test(ar), ar.slice(0, 300));

// ٥) بالإنجليزي: Insured
const en = render(ORDER, 'en');
t('٥) الواجهة الإنجليزية بتقول Insured', /Insured/.test(en), en.slice(0, 400));
// سطر التأمين تحديدًا — الصفحة فيها «Not set» مشروعة في سطر تاني (طريقة السداد مش محددة)
t('٦) سطر التأمين نفسه Insured مش Not set', /Insurance\s*Insured/.test(en) && !/Insurance\s*Not set/.test(en), en.slice(0, 200));

// ٧) الحقل القديم لسه شغال (توافق خلفي)
const legacy = render(Object.assign({}, ORDER, { insurance_type: undefined, ins_type: 'insured' }), 'ar');
t('٧) الرد القديم بـins_type لسه بيظهر مؤمن', /مؤمن/.test(legacy), legacy.slice(0, 300));

// ٨) uninsured
const un = render(Object.assign({}, ORDER, { insurance_type: 'uninsured' }), 'en');
t('٨) uninsured ⇒ Not insured', /Not insured|Uninsured/i.test(un), un.slice(0, 300));

console.log('\nORDER-PAGE-SHOWS-INSURANCE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
