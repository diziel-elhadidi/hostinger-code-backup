'use strict';
// ============================================================================
// SCREEN-EN-WIZARD-ALL-STEPS — الست خطوات في ويزارد الطلب بتترسم إنجليزي (خطوة خطوة).
//   الهارنس: بيحمّل public/app.js + public/reqstep.js في jsdom، **وبيحمّل الديكشنري الحقيقي
//   public/i18n-en.js قبلهم** (jsdom مابيحمّلش السكربت لوحده — أول مرة قست من غيره طلع
//   «الويزارد كله عربي» وده كان عيب هارنس مش عيب شاشة). بيقيس من غير خدمة سيرفر: بيحقن حمولة
//   PORTAL.home ويفتح الويزارد على الخطوة ٦.
//   التشغيل: node test/SCREEN-EN-WIZARD-ALL-STEPS.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const REQSTEP = fs.readFileSync(path.join(ROOT, 'public', 'reqstep.js'), 'utf8');
const AR = /[\u0600-\u06FF]/;
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);

async function render(lang, step) {
  const dom = new JSDOM('<!doctype html><html lang="' + lang + '" dir="' + (lang === 'en' ? 'ltr' : 'rtl') + '"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url: 'https://x.test/?' + (lang === 'en' ? 'lang=en' : 'lang=ar') + '#/client', runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window;
  const anyUser = new Proxy({ username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }, { get: (o, k) => (k in o ? o[k] : true) });
  const ME = new Proxy({ user: anyUser, kind: 'client', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: new Proxy({}, { get: (o, k) => (k in o ? o[k] : []) }), attach: { kinds: [] } }, { get: (o, k) => (k in o ? o[k] : []) });
  W.fetch = async (u) => { const url = String(u); const j = /\/api\/(me|meta)$/.test(url) ? ME : { projects: [] }; return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' }; };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  // الديكشنري الأول — قبل app.js، وإلا L10N.dict يفضل فاضي والترجمة كلها تسقط
  vm.runInContext(ENJS, ctx, { filename: 'i18n-en.js' });
  vm.runInContext("(function(){var ap=Element.prototype.append;Element.prototype.append=function(){var a=[].slice.call(arguments);for(var i=0;i<a.length;i++){var n=a[i];if(n&&n.tagName==='SCRIPT'&&n.onerror){setTimeout(n.onerror,0);}}return ap.apply(this,a);};})();", ctx);
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  vm.runInContext(REQSTEP, ctx, { filename: 'reqstep.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await run(`(async () => {
    S.meta = S.meta || {}; S.meta.user = { username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }; S.meta.settings = { brand_name: 'Diziel', currency: 'EGP' };
    PORTAL.home = { perms: new Proxy({ request: true, map: true, price: true, accounts: true }, { get: (o, k) => (k in o ? o[k] : true) }), settings: {}, account: { balance: 0 }, requests: [], shipments: [], summary: {}, lists: new Proxy({ truck_type_allowed: ['تريلا'], truck_types: ['تريلا'], truck_type_specs: {}, payment_methods: ['نقدي'], calc_units: ['طن'], transport_types: [] }, { get: (o, k) => (k in o ? o[k] : []) }), places: [] };
    PORTAL.projects = []; PORTAL.reqDraft = { step: ${step}, cargo: [], w: {}, tf: {} }; PORTAL.reqResume = true;
    await requestForm();
  })()`);
  await new Promise((r) => setTimeout(r, 450));
  const dict = await run('!!(typeof L10N!=="undefined" && L10N.dict)');
  const text = await run(`String(document.body.textContent || '')`);
  return { text: String(text), dict, lang: await run('L10N.lang'), tr: (x) => run('tr(' + JSON.stringify(String(x)) + ')') };
}

(async () => {
  const WANT = {
    1: [/Request type and date/],
    2: [/Loading place|From \/ to/],
    3: [/Load and cargo|Cargo/],
    4: [/Loading and unloading|Bill of lading|Permit/],
    5: [/Payment/],
    6: [/Review and send \(6 of 6\)/, /I accept the payment terms before sending the request/],
  };
  for (let st = 1; st <= 6; st++) {
    const r = await render('en', st);
    if (!r.dict) { console.log('✗ الديكشنري الإنجليزي ما اتحمّلش — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); }
    const chunks = [...new Set((r.text.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9٪%.:·—«»()\-]*/g) || []).map((x) => x.trim()).filter((x) => x.length > 1))];
    t('خطوة ' + st + ': اترسمت', r.text.length > 150, r.text.slice(0, 100));
    t('خطوة ' + st + ': صفر نص عربي', chunks.length === 0, chunks);
    const want = WANT[st] || [];
    t('خطوة ' + st + ': نص إنجليزي متوقع', want.every((re) => re.test(r.text)), r.text.slice(0, 300));
  }
  // الليبل المرقّم وعلامة الإجباري — على المحرك الحقيقي
  const en1 = await render('en', 2);
  t('ليبل مرقّم: 2. Loading place *', en1.tr('2. مكان التحميل *') === '2. Loading place *', en1.tr('2. مكان التحميل *'));
  t('علامة إجباري: Unloading place *', en1.tr('مكان التفريغ *') === 'Unloading place *', en1.tr('مكان التفريغ *'));
  const ar = await render('ar', 6);
  t('النسخة العربية لسه عربي', /مراجعة وإرسال/.test(ar.text) && /أوافق على شروط الدفع قبل إرسال الطلب/.test(ar.text), ar.text.slice(0, 200));
  t('العربي مايتغيّرش في وضع ar', ar.tr('2. مكان التحميل *') === '2. مكان التحميل *', ar.tr('2. مكان التحميل *'));

  console.log('\nSCREEN-EN-WIZARD-ALL-STEPS: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
