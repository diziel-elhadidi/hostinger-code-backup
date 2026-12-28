'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «عروض الأسعار والتحويل لعقود + رأس البوليصة»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-quotes-sentences.test.js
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
const TPL = [
  ['طلب عروض أسعار للطلب {code}', { code: 'F-1' }, 'Request quotes for order F-1'],
  ['نشر الطلب لكل الموردين — {code}', { code: 'F-1' }, 'Publish the order to all suppliers — F-1'],
  ['سعر العميل من عروض الموردين — {code}', { code: 'F-1' }, 'Client price from supplier quotes — F-1'],
  ['اتعمل {n} طلب: {list}', { n: 2, list: 'A، B' }, 'Created 2 requests: A، B'],
  ['اتفتح {n} عقد: {list}', { n: 1, list: 'C-9' }, 'Opened 1 contracts: C-9'],
  ['رقم التسجيل الضريبي: {v}', { v: '123-456' }, 'Tax registration number: 123-456'],
  ['سجل تجاري: {v}', { v: 'CR-77' }, 'Commercial register: CR-77'],
  ['مكان التحميل: {v}', { v: 'الإسكندرية' }, 'Loading place: الإسكندرية'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'طلب عروض أسعار للطلب ' +", "'نشر الطلب لكل الموردين — ' +", "'سعر العميل من عروض الموردين — ' +", "'اتعمل ' + r.offers.length", "'اتفتح ' + r.contracts.length", "'رقم التسجيل الضريبي: ' +", "'سجل تجاري: ' +", "'مكان التحميل: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
