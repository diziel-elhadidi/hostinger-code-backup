'use strict';
// ============================================================================
// test/ui-067-arabic-digits.test.js — UI-067 (٣١ ديسمبر ٢٠٢٦)
//   العيب: خانة السعر كانت بتحوّل القيمة بـreplace(/[^\d.]/g,'') — و\d في JS لاتيني بس.
//   الموظف المصري بيكتب «١٢٥٠٠» ⇒ القيمة بتتمسح وتتحوّل لصفر من غير أي رسالة.
//   الإصلاح: تطبيع الأرقام العربية/الفارسية على مستوى الصفحة (capture) لأي خانة رقمية،
//   من غير ما يلمس نص حر (خانة فيها حروف) وفيه مخرج صريح data-nodigits.
//   الفحص: بنحمّل public/app.js في DOM (jsdom) ونكتب أرقام عربية في خانات حقيقية.
//   التشغيل: node test/ui-067-arabic-digits.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
  { url: 'https://dashboard.diziel.app/#/offers/new', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
vm.runInContext(SRC, dom.getInternalVMContext(), { filename: 'app.js' });

// بيحاكي كتابة الموظف: بنحط القيمة وبنبعت حدث input زي المتصفح
function type(attrs, value) {
  const el = w.document.createElement('input');
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  w.document.body.appendChild(el);
  el.value = value;
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  return el.value;
}

// ١) خانة السعر الحقيقية: inputmode=numeric
ok(type({ inputmode: 'numeric', placeholder: 'السعر' }, '١٢٥٠٠') === '12500', 'خانة السعر: «١٢٥٠٠» ⇒ 12500');
// ٢) الأرقام اللي فيها فاصلة عشرية
ok(type({ inputmode: 'numeric' }, '١٢٥٠٠.٥٠') === '12500.50', 'فاصلة عشرية عربية: «١٢٥٠٠.٥٠» ⇒ 12500.50');
// ٣) أرقام فارسية (۰۱۲۳) — نفس المشكلة
ok(type({ inputmode: 'numeric' }, '۱۲۳') === '123', 'أرقام فارسية ⇒ لاتينية');
// ٤) خانة نص عادي محتواها أرقام بس (زي حقول الكمية اللي مش متعلّمة inputmode)
ok(type({}, '٤٠٠') === '400', 'خانة نص محتواها أرقام بس ⇒ بتتطبّع');
// ٥) نص حر فيه حروف: مايتلمسش (مش عايزين نقلب ملاحظة الموظف)
ok(type({}, 'ملاحظة ١٠ طن') === 'ملاحظة ١٠ طن', 'نص حر فيه حروف ⇒ زي ما هو');
// ٦) مخرج صريح للخانات اللي مش عايزين نلمسها
ok(type({ 'data-nodigits': '', inputmode: 'numeric' }, '١٢٣') === '١٢٣', 'data-nodigits ⇒ مفيش تطبيع');
// ٧) أرقام لاتينية أصلًا: مفيش تغيير ومفيش كسر
ok(type({ inputmode: 'numeric' }, '500') === '500', 'لاتيني زي ما هو');
// ٨) المؤشر بيفضل في مكانه (مش بيروح لآخر الخانة)
(() => {
  const el = w.document.createElement('input');
  el.setAttribute('inputmode', 'numeric'); w.document.body.appendChild(el);
  el.value = '١٢٣٤٥'; el.setSelectionRange(2, 2);
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  ok(el.value === '12345' && el.selectionStart === 2, 'المؤشر بيفضل مكانه بعد التطبيع', { v: el.value, s: el.selectionStart });
})();
// ٩) الحساب اللي على السعر بيشتغل على الناتج المطبّع (نفس منطق parse اللي في الشاشة)
(() => {
  const raw = '١٢٥٠٠'; const norm = type({ inputmode: 'numeric' }, raw);
  const v = +norm.replace(/[^\d.]/g, '');
  ok(v === 12500, 'السعر اللي بيتحسب = 12500 مش صفر', v);
})();
// ١٠) الفلتر القديم لوحده كان بيرجّع صفر — بنثبّت إن ده اللي اتصلح
ok(+'١٢٥٠٠'.replace(/[^\d.]/g, '') === 0, 'تأكيد العيب القديم: الفلتر اللاتيني لوحده بيدي صفر');

console.log('\nUI-067: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
