'use strict';
// ============================================================================
// SCREEN-EN-WIZARD-STEP6 — خطوة ٦ «مراجعة وإرسال» في ويزارد الطلب بتترسم إنجليزي.
//   الهارنس: بيحمّل public/app.js + public/reqstep.js في jsdom، **وبيحمّل الديكشنري الحقيقي
//   public/i18n-en.js قبلهم** (jsdom مابيحمّلش السكربت لوحده — أول مرة قست من غيره طلع
//   «الويزارد كله عربي» وده كان عيب هارنس مش عيب شاشة). بيقيس من غير خدمة سيرفر: بيحقن حمولة
//   PORTAL.home ويفتح الويزارد على الخطوة ٦.
//   التشغيل: node test/SCREEN-EN-WIZARD-STEP6.test.js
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

async function render(lang) {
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
    PORTAL.projects = []; PORTAL.reqDraft = { step: 6, cargo: [], w: {}, tf: {} }; PORTAL.reqResume = true;
    await requestForm();
  })()`);
  await new Promise((r) => setTimeout(r, 450));
  const dict = await run('!!(typeof L10N!=="undefined" && L10N.dict)');
  const text = await run(`String(document.body.textContent || '')`);
  return { text: String(text), dict, lang: await run('L10N.lang'), tr: (x) => run('tr(' + JSON.stringify(String(x)) + ')') };
}

(async () => {
  const en = await render('en');
  if (!en.dict) { console.log('✗ الديكشنري الإنجليزي ما اتحمّلش — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); }
  const chunks = [...new Set((en.text.match(/[\u0600-\u06FF][\u0600-\u06FF\s0-9٪%.:·—«»()\-]*/g) || []).map((s) => s.trim()).filter((s) => s.length > 1))];
  t('١) خطوة ٦ اترسمت بالإنجليزي', en.text.length > 200, en.text.slice(0, 140));
  t('٢) مفيش أي نص عربي في الشاشة', chunks.length === 0, chunks);
  t('٣) عنوان الخطوة إنجليزي', /Review and send \(6 of 6\)/.test(en.text), en.text.slice(0, 200));
  t('٤) أسماء الخطوات إنجليزي', /Request type and date/.test(en.text) && /From \/ to/.test(en.text) && /Load and cargo/.test(en.text), en.text.slice(0, 400));
  t('٥) سطر الرجوع للتعديل إنجليزي', /go back to any step and edit before sending/.test(en.text), en.text.slice(0, 500));
  t('٦) «الميعاد: حجز الآن» إنجليزي', /Due:\s*Book now/.test(en.text), en.text.slice(0, 600));
  t('٧) «يتحمل التخليص» إنجليزي', /Clearance on:\s*As agreed/.test(en.text), en.text.slice(0, 700));
  t('٨) «المؤكد: كاش» إنجليزي', /Confirmed:\s*Cash/.test(en.text), en.text.slice(-320));
  const plain = en.text.replace(/[\u200e\u200f\u2066-\u2069]/g, '');   // علامات الاتجاه مش نص
  t('٨ب) «مقدم 10٪» بقت down payment', /10% down payment/.test(plain), plain.slice(-200));
  t('٩) الأزرار إنجليزي', /Back/.test(en.text) && /Start the request/.test(en.text), en.text.slice(0, 800));

  // WIZ-NUM-LABEL: ليبلات الويزارد بتيجي «2. مكان التحميل *» — الرقم والنقطة والعلامة جزء من النص.
  //   المحرك لازم يترجم النص ويسيب الرقم والعلامة زي ما هما.
  t('١١) محرك الترجمة بيترجم ليبل مرقّم بعلامة إجباري', en.tr('2. مكان التحميل *') === '2. Loading place *', en.tr('2. مكان التحميل *'));
  t('١٢) وبيعملها مع أي رقم', en.tr('3. مكان التفريغ *') === '3. Unloading place *', en.tr('3. مكان التفريغ *'));
  

  const ar = await render('ar');
  t('١٢) العربي مايتغيّرش في وضع ar', ar.tr('2. مكان التحميل *') === '2. مكان التحميل *', ar.tr('2. مكان التحميل *'));
  t('١٠) النسخة العربية لسه عربي', /مراجعة وإرسال/.test(ar.text) && /أوافق على شروط الدفع قبل إرسال الطلب/.test(ar.text), ar.text.slice(0, 300));

  console.log('\nSCREEN-EN-WIZARD-STEP6: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
