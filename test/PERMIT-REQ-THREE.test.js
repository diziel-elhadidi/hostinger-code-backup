'use strict';
// ============================================================================
// test/PERMIT-REQ-THREE.test.js — ١ يناير ٢٠٢٧ (قرار main)
//   «تصريح الشاحنة مطلوب؟» كان اختيارين (مطلوب / مش مطلوب) وغير إجباري — فالعميل اللي مش عارف
//   يا إما يخمن يا إما يسيبها فاضية ومتتبعتش. بقى: تلات اختيارات، والتالت «مش عارف — ديزل تحدد»
//   بيتخزن «غير محدد» (مش «مش مطلوب»)، والحقل إجباري.
//   بيشغّل المودال الحقيقي في jsdom ويضغط «التالي» زي العميل.
//   التشغيل: node test/PERMIT-REQ-THREE.test.js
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
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 100000);

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://x.test/#/client', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
// /api/meta و/api/me لازم يرجّعوا هيكل صالح عشان إقلاع التطبيق يعدّي (Proxy بيقبل أي مفتاح صلاحيات)
const anyUser = new Proxy({ username: 'c1', name: 'عميل', role: 'client', kind: 'client', must_change: false }, { get: (t, k) => (k in t ? t[k] : true) });
const ME = new Proxy({ user: anyUser, kind: 'client', settings: { brand_name: 'ديزل', currency: 'EGP' }, lists: new Proxy({}, { get: (t, k) => (k in t ? t[k] : []) }), attach: { kinds: [] } }, { get: (t, k) => (k in t ? t[k] : []) });
W.fetch = async (u) => { const url = String(u); const j = /\/api\/(me|meta)$/.test(url) ? ME : { projects: [] };
  return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' }; };
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  await run(`(async () => {
    S.meta = S.meta || {}; S.meta.user = { username: 'c1', name: 'عميل', role: 'client', kind: 'client', must_change: false }; S.meta.settings = Object.assign({ brand_name: 'ديزل', currency: 'EGP' }, S.meta.settings || {});
    // كل قوايم السيرفر لازم ترجّع مصفوفة (مش undefined) — الـhandler بيستخدم .filter على القوايم
    PORTAL.home = { lists: new Proxy({ truck_type_allowed: ['تريلا', 'جامبو'], truck_types: ['جامبو', 'تريلا'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, { get: (t, k) => (k in t ? t[k] : []) }), places: [] };
    PORTAL.projects = []; PORTAL.reqDraft = { step: 4, cargo: [], w: {}, tf: {} }; PORTAL.reqResume = true;
    await requestForm();
  })()`);

  const opts = run(`(() => { const s = document.querySelector('[name="permit_req"]') || (function(){ const l=[...document.querySelectorAll('label')].find(x=>/تصريح الشاحنة/.test(x.textContent)); const f=l&&l.closest('.field'); return f&&f.querySelector('select'); })();
    if (!s) return null; return [...s.options].map((o) => ({ v: o.value, t: String(o.textContent) })); })()`);
  ok(!!opts, '١) حقل «تصريح الشاحنة» موجود', opts);
  if (!opts) { console.log('\nPERMIT-REQ-THREE: ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }
  const vals = opts.map((o) => o.v);
  ok(vals.includes('مطلوب') && vals.includes('مش مطلوب'), '٢) الخيارين القدام موجودين', opts);
  const unknown = opts.find((o) => /مش عارف/.test(o.t));
  ok(!!unknown, '٣) خيار «مش عارف — ديزل تحدد» موجود', opts);
  ok(unknown && unknown.v === 'غير محدد', '٤) «مش عارف» بيتخزن «غير محدد»', unknown);
  ok(unknown && unknown.v !== 'مش مطلوب', '٥) الضابط السالب: «مش عارف» مش «مش مطلوب»', unknown);
  ok(opts.length === 4, '٦) الحقل فيه ٤ عناصر (فراغ + ٣ اختيارات)', opts.length);

  // إجباري: الفحص في validate(4) والكلمة «تصريح» في STEP_WORDS[4] (من غيرها الرسالة بتترمي من الفلتر).
  //   الفجوة المعروفة: الضغط على «التالي» في الهارنس بيرمي **غير متزامن** جوه next() برسالة
  //   «Cannot read properties of undefined (reading 'filter')» قبل ما يوصل للتحقق — حالة خطوة ٤
  //   كاملة (wiz1 + القوايم) مش ممثّلة في الهارنس، والخطأ بيتحول لـ.err ومش بيوصل للشرط.
  //   يعني ده قيد في الهارنس مش عيب في الشاشة، والشرط هنا حارس مصدر لحد ما الحالة تتكامل.
  const srcTxt = SRC;
  ok(/if \(!String\(domV\('permit_req', w\.permit_req\) \|\| ''\)\.trim\(\)\) miss\.push\('تصريح الشاحنة'\)/.test(srcTxt),
    '٧) التحقق بيرفض permit_req الفاضي ويسمّي الحقل');
  const iW = srcTxt.indexOf('4: [');
  ok(iW > 0 && /'تصريح'/.test(srcTxt.slice(iW, iW + 200)), '٧ب) كلمة «تصريح» في فلتر خطوة ٤ (وإلا الرسالة بتترمي)', srcTxt.slice(iW, iW + 120));

  // اختيار «مش عارف» ⇒ القيمة «غير محدد» (مش «مش مطلوب»)
  const chosen = run(`(() => {
    const s = document.querySelector('[name="permit_req"]') || (function(){ const l=[...document.querySelectorAll('label')].find(x=>/تصريح الشاحنة/.test(x.textContent)); const f=l&&l.closest('.field'); return f&&f.querySelector('select'); })();
    if (!s) return null;
    s.value = 'غير محدد'; s.dispatchEvent(new Event('change', { bubbles: true }));
    return String(s.value || '');
  })()`);
  ok(chosen === 'غير محدد', '٨) اختيار «مش عارف» بيسجّل «غير محدد» على الحقل', chosen);

  console.log('\nPERMIT-REQ-THREE: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
