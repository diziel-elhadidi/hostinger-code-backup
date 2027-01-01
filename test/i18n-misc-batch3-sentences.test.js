'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ٣» (٣٠ جملة: أسطول · سواقين · بوليصة)
// كل قالب في القاموس له ترجمة بنفس المتغيّرات، و trf بتحقن القيمة.
//   node test/i18n-misc-batch3-sentences.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const byAr = new Map(); for (const v of Object.values(CAT.entries)) if (v && v.ar) byAr.set(v.ar, v);
const EN = {}; for (const [ar, v] of byAr) EN[ar] = v.en || ar;
const m = APP.match(/function trf\(tpl, vars\) \{[\s\S]*?\n\}/);
const make = (dict) => (m ? new Function('tr', m[0] + '\nreturn trf;')((s) => (dict[s] === undefined ? s : dict[s])) : null);
const trfEn = make(EN), trfAr = make((s) => s);
const vars = (t) => (String(t).match(/\{\w+\}/g) || []).join(',');
const TPL = [
  ['افتراضي النوع: {v}'],
  ['طلب تحويل ← {v}'],
  ['تحويل مسؤولية مصروف {v}'],
  ['كشف مصاريف العربية {v}'],
  ['لينك مشاركة — {v}'],
  ['تصنيف {v}'],
  [' · إثبات: {v}'],
  ['سطر {v}'],
  ['صدرت البوليصة {v}'],
  ['رابط التتبع للسائق — {v}'],
  ['حساب دخول جديد — {v}'],
  ['أهلاً {v}'],
  ['استثناء من شروط التحرك — {v}'],
  ['التحرك للتحميل مش متاح — {v}'],
  ['كود {v}'],
  ['صادر إلكترونياً من نظام ديزل — رقم العقد {v}'],
  ['اتعمل طلب {v}'],
  ['نوع النقل: {v}'],
  [' · بروز: {v}'],
  ['فاوض على السعر — {v}'],
  ['رفع مستند للعربية {v}'],
  ['ربط مقطورة بالعربية {v}'],
  ['فك المقطورة عن {v}'],
  ['التوكيل: {v}'],
  ['ملف العربية {v}'],
  ['اتعمل سجل السائق {v}'],
  ['ملف السواق {v}'],
  ['السواق: {v}'],
  ['ملاحظة السائق: {v}'],
  ['مراجعة السائق {v}'],
];
for (const [tpl] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  if (!e) continue;
  ok(vars(e.en) === vars(tpl), 'نفس المتغيّرات: ' + tpl, vars(e.en));
  const got = trfEn ? trfEn(tpl, { v: 'X' }) : '';
  ok(got.indexOf('X') > -1 && got.indexOf('{') === -1, 'إنجليزي: القيمة اتحقنت: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, { v: 'X' }) : '';
  ok(ar.indexOf('X') > -1 && ar.indexOf('{') === -1, 'عربي: القيمة اتحقنت: ' + tpl, ar);
}
for (const o of ["'افتراضي النوع: ' +", "'طلب تحويل ← ' +", "'كشف مصاريف العربية ' +", "'لينك مشاركة — ' +", "'صدرت البوليصة ' +", "'أهلاً ' +", "'نوع النقل: ' +", "'التوكيل: ' +", "'ملف العربية ' +", "'مراجعة السائق ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
