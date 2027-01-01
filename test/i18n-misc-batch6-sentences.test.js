'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ٦» (١٩ قالب: موافقات · مشاركة · حدود الأحمال · رسوم الوزن)
//   node test/i18n-misc-batch6-sentences.test.js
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
  ['هذا التعديل يحتاج موافقة مستخدم آخر. الطلب رقم {v1}'],
  ['حتى {v1}'],
  ['اتفعل: {v1}'],
  ['مش متاح{v1}{v2}'],
  ['آخر مشاركة: {v1} · {v2}{v3}'],
  ['الحد القانوني للشاحنة {v1}: {v2} طن ({v3} — {v4}).{v5}'],
  [' الوزن {v1} طن داخل الحد.'],
  ['الوزن {v1} طن: زيادة {v2}% — حتى ٥٪ مسموح بدون غرامة.'],
  ['مقفول {v1}'],
  ['المسؤول: {v1} · الدليل: {v2}{v3}'],
  ['اتعمل {v1} — {v2}{v3}'],
  ['السبب: {v1} · اتبعت: {v2}{v3}'],
  ['الموافقة الأولى {v1}{v2}{v3} · آخر تغيير {v4}{v5}'],
  ['من {v1}'],
  ['الشركة: {v1}'],
  ['مؤقت (المطبوع {v1})'],
  ['لحد {v1}% فوق الحد القانوني — {v2} جنيه على كل طن زيادة من أول طن (شاملة الضريبة). '],
  [' جنيه ({v1} طن × {v2})'],
  ['الإجمالي {v1} طن · الحد {v2} طن · الزيادة {v3} · {v4} · {v5}'],
];
for (const [tpl] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  if (!e) continue;
  ok(vars(e.en) === vars(tpl), 'نفس المتغيّرات: ' + tpl, vars(e.en));
  const got = trfEn ? trfEn(tpl, { v1: 'X1', v2: 'X2', v3: 'X3', v4: 'X4', v5: 'X5' }) : '';
  ok(got.indexOf('X1') > -1 && got.indexOf('{') === -1, 'إنجليزي: القيم اتحقنت: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, { v1: 'X1', v2: 'X2', v3: 'X3', v4: 'X4', v5: 'X5' }) : '';
  ok(ar.indexOf('X1') > -1 && ar.indexOf('{') === -1, 'عربي: القيم اتحقنت: ' + tpl, ar);
}
for (const o of ["'هذا التعديل يحتاج موافقة مستخدم آخر. الطلب رقم ' +", "'اتفعل: ' +", "'آخر مشاركة: ' +", "'الحد القانوني للشاحنة ' +", "'السبب: ' +", "'الموافقة الأولى ' +", "'مؤقت (المطبوع ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
