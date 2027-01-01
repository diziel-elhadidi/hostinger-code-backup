'use strict';
// ============================================================================
// CLIENT-WHATSAPP-EXIT-01 — قرار محمد ١ يناير ٢٠٢٧: زرار «أكمل على واتساب» يتشال
// من مودال الطلب في تطبيق العميل. الطلب يبدأ ويتكمّل جوه التطبيق؛ واتساب يفضل
// قناة دعم/دخول من برّه (الطوارئ · لينك الموقع · طلب الإلغاء لما الإلغاء مش متاح).
//
//   اللي بيثبته التيست:
//     ١) مفيش زرار ولا بناء رسالة واتساب في مودال الطلب (ولا كود ميت بجهّز رسالة).
//     ٢) نص الزرار اتشال من الكتالوج ومن ملف الإنجليزي.
//     ٣) المودال لسه بيرسم الخطوات: شريط الخطوات + محتوى الخطوة + رسالة الخطأ.
//     ٤) قنوات واتساب التانية لسه موجودة (ما اتشالتش بالغلط).
//   node test/test_CLIENT-WHATSAPP-EXIT-01_no_wa_in_request_modal.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const EN_SRC = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

// ١) مفيش زرار ولا باني رسالة
ok('مفيش دالة waOrdBtn في الكود', !/waOrdBtn\s*=/.test(APP), (APP.match(/waOrdBtn/g) || []).length);
ok("مفيش نص الزرار '💬 أكمل على واتساب' في الكود", APP.indexOf("'💬 أكمل على واتساب'") < 0);
ok('مودال الطلب مابيبنيش رسالة واتساب من الفورم', !/waHref\s*=\s*\(\)\s*=>/.test(APP), (APP.match(/waHref/g) || []).length);

// ٢) النص اتشال من الكتالوج ومن ملف الإنجليزي
const catHit = Object.values(CAT.entries || {}).filter((e) => e && String(e.ar || '').includes('أكمل على واتساب'));
ok('مدخل الكتالوج اتشال', catHit.length === 0, catHit);
const win = {}; new Function('window', EN_SRC)(win);
const enHit = Object.keys(win.I18N_EN || {}).filter((k) => k.includes('أكمل على واتساب'));
ok('مدخل الإنجليزي اتشال', enHit.length === 0, enHit);

// ٣) المودال لسه بيرسم الخطوات — بننفّذ تعبير الرسم الحقيقي
const m = /box\.replaceChildren\(\.\.\.(\[buildStepper\(\)[\s\S]*?\]\.filter\(Boolean\))\);/.exec(APP);
ok('لقيت تعبير رسم المودال', !!m);
if (m) {
  const render = new Function('buildStepper', 'badge', 'activePane', 'step', 'err', 'return ' + m[1] + ';');
  const stepper = { tag: 'STEPPER' }, pane = { tag: 'PANE' }, err = { tag: 'ERR' };
  const kids = render(() => stepper, null, () => pane, 3, err);
  ok('المودال بيرسم ٣ عناصر (خطوات + محتوى + خطأ)', kids.length === 3, kids.map((k) => k && k.tag));
  ok('شريط الخطوات موجود', kids[0] === stepper);
  ok('محتوى الخطوة موجود', kids[1] === pane);
  ok('مفيش أي لينك واتساب جوه المودال', !kids.some((k) => k && String(k.className || k.tag || '').includes('wa')), kids.map((k) => k && k.tag));
}

// ٤) قنوات واتساب التانية ما اتلمستش
ok('زرار واتساب الطوارئ موجود', APP.includes("waButton(coWa(), 'واتساب الطوارئ'"));
ok('لينك الدعم في الموقع موجود', APP.includes("'كلّمنا على واتساب'"));
ok('«اطلب إلغاء على واتساب» لما الإلغاء مش متاح موجود', APP.includes("'اطلب إلغاء على واتساب'"));
ok('الدوال المشتركة waLink/waButton موجودة', /function waLink\(/.test(APP) && /function waButton\(/.test(APP));

console.log('\nCLIENT-WHATSAPP-EXIT-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
