'use strict';
// ============================================================================
// test/test_DASH-ONBOARD-STEP-UNTRANSLATED-EN_guide.js — DASH-ONBOARD-STEP-UNTRANSLATED-EN
//   العيب (١ يناير ٢٠٢٧): بلوك خطوات الأونبوردينج في الهيدر بيفضل عربي في وضع EN:
//   «خطوة ٢ من ٦ · ٥٠٪ مكتمل · القادمة: أرسل العرض» — النص كان مكتوب كـtemplate literal
//   في public/app.js من غير أي مرور على محرك الترجمة.
//   الحل: النص بقى trf('خطوة {n} من {t} · {p}% مكتمل', …) + trf(' · القادمة: {s}')،
//   والمفاتيح اتضافت للكتالوج الإنجليزي (i18n-en.js + i18n/catalog.json).
//   الفحص بيرسم الدليل الحقيقي (guideOpen من public/app.js) في jsdom بوضع EN
//   وبيقرا نص الهيدر من الـDOM — مش grep.
//   التشغيل: node test/test_DASH-ONBOARD-STEP-UNTRANSLATED-EN_guide.js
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

const GUIDE = {
  role: 'client', total: 6, done_count: 1, pct: 50, first_incomplete: 's2',
  steps: [
    { id: 's1', ord: 1, title: 'أنشئ حسابك', title_en: 'Create your account', body: 'سجّل بياناتك.', body_en: 'Enter your details.', done: true },
    { id: 's2', ord: 2, title: 'أرسل العرض', title_en: 'Send the quote', body: 'اختار عرض سعر.', body_en: 'Choose a price quote.', done: false },
    { id: 's3', ord: 3, title: 'تابع النقلة', title_en: 'Follow the trip', body: 'تابع من الشاشة.', body_en: 'Follow it from the screen.', done: false },
  ],
};

(async () => {
  const dom = new JSDOM('<!doctype html><html lang="en" dir="ltr"><body><div id="main"></div></body></html>',
    { url: 'https://dashboard.diziel.app/app/#/dashboard', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => GUIDE, text: async () => JSON.stringify(GUIDE) });
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  ok(!err, 'app.js اتحمّل في DOM حقيقي', err && (err.name + ': ' + err.message));
  if (err) { console.log('\nالنتيجة: ' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

  // نحمّل الكتالوج الإنجليزي الحقيقي بنفس محرك التطبيق (dzKeyNorm + look) ونبدّل الواجهة للإنجليزي
  const catJson = JSON.stringify(CAT);
  await vm.runInContext(`(async () => {
    await new Promise((r) => setTimeout(r, 60));
    new Function(${catJson})();                       // بينفّذ window.I18N_EN={...} على الـwindow الحقيقي
    L10N.lang = 'en'; L10N.dict = Object.create(null); L10N.idx = new Map(); L10N.memo = new Map();
    for (const [k0, v] of Object.entries(window.I18N_EN || {})) L10N.dict[dzKeyNorm(k0)] = v;
    document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr';
    S.meta = { user: { id: 1, name: 'Owner', role: 'admin', username: 'owner' }, settings: {}, entities: {}, lists: {} };
    S.data = {}; S.ui = {};
    try { await guideOpen('s2', true); } catch (e) { window.__gErr = String(e && e.message); }
  })()`, ctx);

  const doc = w.document;
  const head = doc.querySelector('.dz-gd-h small');
  const title = doc.querySelector('.dz-gd-h h3');
  const closeBtn = doc.querySelector('.dz-gd-x');
  ok(!!head, 'الدليل اترسم في الـDOM', vm.runInContext('window.__gErr || ""', ctx));
  const headTxt = head ? head.textContent : '';
  const titleTxt = title ? title.textContent : '';
  // عنوان الخطوة نفسه جاي من السيرفر (بيانات) — بنشيله ونفحص نص الواجهة بس
  const uiPart = headTxt;   // كل السطر (بما فيه عنوان الخطوة الجاية) لازم يكون إنجليزي
  ok(uiPart.length > 0 && !AR.test(uiPart), 'سطر «خطوة … من … · …% مكتمل · القادمة» إنجليزي بالكامل في وضع EN (بما فيه عنوان الخطوة)', headTxt);
  ok(!AR.test(titleTxt), 'عنوان الدليل إنجليزي في وضع EN', titleTxt);
  ok(/step 2 of 6/i.test(headTxt), 'النص بيقول step 2 of 6 (مش «خطوة ٢ من ٦»)', headTxt);
  ok(/next:/i.test(headTxt), 'بيقول next: للخطوة الجاية', headTxt);
  ok(closeBtn && !AR.test(closeBtn.getAttribute('aria-label') || ''), 'aria-label بتاع الإغلاق إنجليزي', closeBtn && closeBtn.getAttribute('aria-label'));

  console.log('\nDASH-ONBOARD-STEP-UNTRANSLATED-EN: ' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
