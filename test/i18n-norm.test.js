'use strict';
// تطبيع مفتاح الترجمة على الطرفين (٢٢ ديسمبر ٢٠٢٦): الفاصلة العربية «،» والفاصلة اللاتينية «,»
// لازم يوصلوا لنفس المفتاح — وإلا كل جملة فيها «،» في القاموس بتفشل وقت العرض.
//   node test/i18n-norm.test.js
const fs = require('node:fs');
const path = require('node:path');
const norm = require(path.join(__dirname, '..', 'public', 'i18n-norm.js'));

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

ok(typeof norm === 'function', 'دالة التطبيع موجودة (public/i18n-norm.js)');

// ١) الفاصلة: نفس المفتاح بالعربي واللاتيني
const ar = 'ديزل، شركة الشبكة العنكبوتية، وسيط شحن';
const en = 'ديزل, شركة الشبكة العنكبوتية, وسيط شحن';
ok(norm(ar) === norm(en), '«،» و«,» بيوصلوا لنفس المفتاح', norm(ar));

// ٢) نفس القاعدة على الطرفين: القاموس بيتخزن مطبَّع، والبحث بيتطبع — فالجملة بتلاقي مفتاحها
const cat = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'catalog.json'), 'utf8'));
const dict = new Map();
for (const k of Object.keys(cat.entries)) {
  const e = cat.entries[k];
  if (e && e.ar && e.en) dict.set(norm(e.ar), e.en);
}
// نختار جملة من القاموس نفسها فيها «،» — مش جملة من عندنا
const sample = [...dict.keys()].find((t) => t.includes(',') && t.length > 60) || '';
ok(!!sample, 'القاموس فيه جملة طويلة بفاصلة', sample.slice(0, 50));
const original = Object.keys(cat.entries).map((k) => cat.entries[k]).find((e) => e && e.ar && norm(e.ar) === sample);
ok(!!original, 'الجملة ليها مفتاح مطبَّع');
const withLatinComma = original ? original.ar.replace(/،/g, ',') : '';
ok(!!withLatinComma && dict.has(norm(withLatinComma)), 'نفس الجملة بفواصل لاتينية بتلاقي نفس المفتاح', 'ده كان العيب الأصلي');
ok(dict.get(norm(withLatinComma)) === dict.get(norm(original ? original.ar : '')), 'الترجمة نفسها في الحالتين');

// ٣) تطبيع تاني: تشكيل، تطويل، مسافات مزدوجة، أرقام عربية
ok(norm('مَرْحَبًا') === norm('مرحبا'), 'التشكيل بيتشال');
ok(norm('مـــرحبا') === norm('مرحبا'), 'التطويل بيتشال');
ok(norm('  أ   ب  ') === 'أ ب', 'المسافات المزدوجة بتتوحد');
ok(norm('١٢٣') === '123', 'الأرقام العربية بتتحول لاتينية');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — التطبيع على الطرفين واحد');
