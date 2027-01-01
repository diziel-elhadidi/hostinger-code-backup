'use strict';
// ============================================================================
// test/test_GUIDE-STEPS-NO-ENGLISH-TITLES_guide-en.js — GUIDE-STEPS-NO-ENGLISH-TITLES
//   العيب (١ يناير ٢٠٢٧): دليل الخطوات في وضع EN كان بيعرض عناوين وشرح عربي
//   («أنشئ حسابك» · «أرسل العرض») لأن الخطوات جاية من جدول guide_steps بعربي بس.
//   القرار (محمد عبر main): الشاشة كلها بلغة واحدة — الإطارات **والبيانات**.
//   الحل: عمود body_en (nullable، بنفس نمط الترحيل المتكرر) + ٥٠ عنوان و٥٠ شرح إنجليزي
//   في guide.js، والرندر بيختار بـL10N.lang.
//   الفحص بيرسم الدليل الحقيقي في jsdom ويقرا نص الـdrawer كله — مش grep.
//   التشغيل: node test/test_GUIDE-STEPS-NO-ENGLISH-TITLES_guide-en.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const AR = /[\u0600-\u06FF]/;
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

// خطوات زي ما السيرفر بيرجّعها بعد الإصلاح (title_en/body_en موجودين)
const GUIDE = {
  role: 'client', total: 6, done_count: 1, pct: 50, first_incomplete: 'c2',
  steps: [
    { id: 'c1', ord: 1, title: 'سجّل وأكّد الموبايل', title_en: 'Sign up and verify your phone', body: 'تأكد من رقم موبايلك.', body_en: 'Confirm your mobile number.', done: true },
    { id: 'c2', ord: 2, title: 'اطلب شحنة (مسار + نوع)', title_en: 'Request a shipment (route + type)', body: 'حدد مكان التحميل والتسليم.', body_en: 'Set the loading and delivery points.', done: false },
    { id: 'c3', ord: 3, title: 'استلم عرض السعر', title_en: 'Receive your quote', body: 'راجع العروض.', body_en: 'Review the quotes.', done: false },
  ],
};

async function render(lang) {
  const dom = new JSDOM('<!doctype html><html lang="' + lang + '" dir="' + (lang === 'en' ? 'ltr' : 'rtl') + '"><body><div id="main"></div></body></html>',
    { url: 'https://dashboard.diziel.app/app/#/dashboard', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => GUIDE, text: async () => JSON.stringify(GUIDE) });
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  if (err) return { err };
  const cat = JSON.stringify(CAT);
  await vm.runInContext(`(async () => {
    await new Promise((r) => setTimeout(r, 60));
    new Function(${cat})();
    L10N.lang = '${lang}'; L10N.dict = Object.create(null); L10N.idx = new Map(); L10N.memo = new Map();
    for (const [k0, v] of Object.entries(window.I18N_EN || {})) L10N.dict[dzKeyNorm(k0)] = v;
    document.documentElement.lang = '${lang}'; document.documentElement.dir = '${lang === 'en' ? 'ltr' : 'rtl'}';
    S.meta = { user: { id: 1, name: 'Owner', role: 'admin', username: 'owner' }, settings: {}, entities: {}, lists: {} };
    S.data = {}; S.ui = {};
    try { await guideOpen('c2', true); } catch (e) { window.__gErr = String(e && e.message); }
  })()`, ctx);
  return { dom, w, doc: w.document };
}

(async () => {
  // ── EN: صفر حرف عربي في الـdrawer كله (عنوان · شرح · قايمة الخطوات · سطر التقدم) ──
  const E = await render('en');
  ok(!E.err, 'app.js اتحمّل في DOM حقيقي', E.err && E.err.message);
  const drawer = E.doc.querySelector('.dz-gdrawer');
  ok(!!drawer, 'الدليل اترسم');
  const all = drawer ? drawer.textContent : '';
  ok(all.length > 0 && !AR.test(all), 'وضع EN: مفيش ولا حرف عربي في الدليل كله (عناوين + شرح + القادمة)', (all.match(/[\u0600-\u06FF][^|]{0,30}/) || [''])[0]);
  ok(/Sign up and verify your phone/.test(all), 'عنوان الخطوة إنجليزي', all.slice(0, 120));
  ok(/Set the loading and delivery points|Confirm your mobile number|Review the quotes/.test(all), 'شرح الخطوات إنجليزي');

  // ── AR: العربي ما اتغيرش ──
  const A = await render('ar');
  const arDrawer = A.doc.querySelector('.dz-gdrawer');
  const arAll = arDrawer ? arDrawer.textContent : '';
  ok(/سجّل وأكّد الموبايل/.test(arAll), 'وضع AR: العنوان العربي زي ما هو', arAll.slice(0, 100));
  ok(/حدد مكان التحميل والتسليم/.test(arAll), 'وضع AR: الشرح العربي زي ما هو');
  ok(!/Sign up and verify/.test(arAll), 'وضع AR: مفيش عنوان إنجليزي بيسرّب');

  console.log('\nGUIDE-STEPS-NO-ENGLISH-TITLES: ' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
