'use strict';
// ============================================================================
// pricelabel-single-source.test.js — UI-199: نسخة واحدة من قاعدة عرض السعر.
//   الحارس: الموديول المختبر (pricelabel.js) هو **جسر** للوحدة اللي الشاشة بتحمّلها
//   (public/pricelabel.js)، والشاشة بتفوّض لها بدل ما تكرر القاعدة.
//   أي نسخة تانية من المنطق = انحراف محتمل بين السيرفر والشاشة = فشل.
//   التشغيل: node test/pricelabel-single-source.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

const rootSrc = fs.readFileSync(path.join(ROOT, 'pricelabel.js'), 'utf8');
const pubSrc = fs.readFileSync(path.join(ROOT, 'public', 'pricelabel.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

// ١) الجسر: مفيش منطق في الجذر
t('١) pricelabel.js في الجذر جسر للوحدة (مفيش دالة عرض مكررة)', !/function\s+priceLabel/.test(rootSrc) && /require\(['"]\.\/public\/pricelabel\.js['"]\)/.test(rootSrc), rootSrc.slice(0, 160));
const N = require(path.join(ROOT, 'pricelabel.js'));
t('٢) الجسر بيرجّع نفس الوحدة بالظبط', N === require(path.join(ROOT, 'public', 'pricelabel.js')));

// ٣) نفس الملف بيشتغل في المتصفح: بيحط window.DZPriceLabel
const sandbox = { module: undefined };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(pubSrc, sandbox);
const B = sandbox.DZPriceLabel;
t('٣) في المتصفح بيطلع DZPriceLabel', !!B && typeof B.priceLabel === 'function', typeof sandbox.DZPriceLabel);

// ٤) نفس النتيجة في البيئتين على نفس الحالات
const fmt = (n, cur) => String(n) + (cur ? ' ' + cur : '');
const cases = [
  { row: { price_min: 12000, price_max: 18000 }, want: 'من 12000 ج.م إلى 18000 ج.م', cur: 'ج.م' },
  { row: { price_min: 18000, price_max: 12000 }, want: 'من 12000 ج.م إلى 18000 ج.م', cur: 'ج.م' },
  { row: { price_min: 5000, price_max: 5000 }, want: '5000 ج.م', cur: 'ج.م' },
  { row: { price_min: 9000 }, want: 'من 9000 ج.م', cur: 'ج.م' },
  { row: { price_max: 9000 }, want: 'حتى 9000 ج.م', cur: 'ج.م' },
  { row: { price: 15000 }, want: '15000 ج.م', cur: 'ج.م' },
  { row: { price_min: 0, price_max: 0, price: 0 }, want: N.ON_REQUEST, cur: 'ج.م' },
  { row: {}, want: N.ON_REQUEST, cur: 'ج.م' },
  { row: { price_min: '4,000', price_max: '6,500' }, want: 'من 4000 ج.م إلى 6500 ج.م', cur: 'ج.م' },
];
let bad = [];
for (const c of cases) {
  const a = N.priceLabel(c.row, fmt, c.cur);
  const b = B.priceLabel(c.row, fmt, c.cur);
  if (a !== c.want || b !== c.want || a !== b) bad.push(JSON.stringify(c.row) + ' → node=' + a + ' · browser=' + b + ' · متوقع=' + c.want);
}
t('٤) النتيجة واحدة في نود والمتصفح على ' + cases.length + ' حالة', bad.length === 0, bad.join(' | '));

// ٥) الترجمة: الشاشة بتعدّي trf فالنص الإنجليزي يطلع إنجليزي (مش عربي في شاشة EN)
const en = { 'من {v1} إلى {v2}': 'From {v1} to {v2}', 'من {v1}': 'From {v1}', 'حتى {v1}': 'Up to {v1}', [N.ON_REQUEST]: 'Price reaches you after review' };
const trf = (tpl, vars) => String(en[tpl] || tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
t('٥) بالإنجليزي: النطاق «From … to …»', N.priceLabel({ price_min: 1000, price_max: 2000 }, fmt, 'EGP', trf) === 'From 1000 EGP to 2000 EGP', N.priceLabel({ price_min: 1000, price_max: 2000 }, fmt, 'EGP', trf));
t('٦) بالإنجليزي: «حتى» بتبقى «Up to»', N.priceLabel({ price_max: 900 }, fmt, 'EGP', trf) === 'Up to 900 EGP', N.priceLabel({ price_max: 900 }, fmt, 'EGP', trf));
t('٧) بالإنجليزي: من غير سعر مش بيرجّع نص عربي', !/[\u0600-\u06FF]/.test(N.priceLabel({}, fmt, 'EGP', trf)), N.priceLabel({}, fmt, 'EGP', trf));

// ٨) الشاشة بتفوّض للوحدة ومش بتعيد كتابة القاعدة
t('٨) app.js بينادي window.DZPriceLabel', /function offerPriceLabel\(r\)[\s\S]{0,320}window\.DZPriceLabel/.test(app));
t('٩) app.js مفيش فيه نسخة تانية من حساب النطاق', !/Math\.min\(lo, hi\)/.test(app) && !/price_max\s*\)/.test(app.slice(app.indexOf('function offerPriceLabel'), app.indexOf('function offerPriceLabel') + 700)));
t('١٠) index.html بيحمّل /pricelabel.js قبل /app.js', (() => { const i = html.indexOf('/pricelabel.js'); const j = html.indexOf('/app.js?'); return i > -1 && j > -1 && i < j; })());

// ١١) القاعدة لسه بتتطابق مع قرار محمد: مفيش رقم في حالة «من غير سعر»
t('١١) «السعر بيوصلك بعد المراجعة» من غير أي رقم', !/\d/.test(N.priceLabel({}, fmt, 'ج.م')));

console.log('\npricelabel-single-source: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
