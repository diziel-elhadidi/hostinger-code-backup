'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ٢» (٢٤ جملة في شاشات مختلفة)
// التيست بيتأكد إن كل قالب في القاموس له ترجمة إنجليزية بنفس المتغيّرات،
// وإن trf الحقيقية بتحقن القيمة صح، وإن اللزق القديم مشي.
//   node test/i18n-misc-batch2-sentences.test.js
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
  ['تعذّر تحميل الفلاتر: {v}', 'Could not load filters: {v}'],
  ['فُتح الفلتر: {v}', 'Filter opened: {v}'],
  ['تحويل إلى عميل — {v}', 'Convert to client — {v}'],
  ['تسجيل تواصل — {v}', 'Log contact — {v}'],
  ['تواصل بخصوص الطلب {v}', 'Contact about request {v}'],
  ['مشاكل الرحلات — {v}', 'Trip issues — {v}'],
  [' · فوق الهدف: {v}', ' · above target: {v}'],
  ['تم رفع {v}', 'Uploaded {v}'],
  ['بند: {v}', 'Item: {v}'],
  ['توليد المفتاح في المتصفح فشل: {v}', 'Key generation in the browser failed: {v}'],
  ['تصدير المفتاح فشل: {v}', 'Key export failed: {v}'],
  ['التنزيل فشل: {v}', 'Download failed: {v}'],
  [' • آخر دخول {v}', ' • last login {v}'],
  ['قراءة {v}', 'Reading {v}'],
  [' · العدد {v}', ' · count {v}'],
  ['القرار المرجعي (إجباري): {v}', 'Reference decision (required): {v}'],
  ['تسمية مرحلة في: {v}', 'Phase label in: {v}'],
  ['رصيد الإجازات السنوية {v}', 'Annual leave balance {v}'],
  ['تم تسجيل {v}', 'Recorded {v}'],
  ['صورة وجه مرجعية للسائق {v}', 'Driver reference face photo {v}'],
  ['معامل: {v}', 'Coefficient: {v}'],
  ['التدوير فشل: {v}', 'Rotation failed: {v}'],
  [' · صفوف مرجعية بتفضل: {v}', ' · reference rows remaining: {v}'],
  ['فشل تحميل الحملات: {v}', 'Could not load campaigns: {v}'],
];
for (const [tpl] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  if (!e) continue;
  ok(vars(e.en) === vars(tpl), 'نفس المتغيّرات في الإنجليزي: ' + tpl, vars(e.en));
  const got = trfEn ? trfEn(tpl, { v: 'X' }) : '';
  ok(got.indexOf('X') > -1 && got.indexOf('{') === -1, 'إنجليزي: القيمة اتحقنت: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, { v: 'X' }) : '';
  ok(ar.indexOf('X') > -1 && ar.indexOf('{') === -1, 'عربي: القيمة اتحقنت: ' + tpl, ar);
}
for (const o of ["'تعذّر تحميل الفلاتر: ' +", "'فُتح الفلتر: ' +", "'تحويل إلى عميل — ' +", "'تسجيل تواصل — ' +", "'تم رفع ' +", "'بند: ' +", "'معامل: ' +", "'التدوير فشل: ' +", "'فشل تحميل الحملات: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
