'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «توزيع الأرباح والصلاحيات»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-profit-share-sentences.test.js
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
  ['ينتهي: {d}', { d: '2027-01-01' }, 'Ends: 2027-01-01'],
  ['نصيبي من أرباح {p}', { p: 'ديسمبر ٢٠٢٦' }, 'My share of ديسمبر ٢٠٢٦ profit'],
  ['أرقام الشركة لشهر {p}: إيراد {rev} — صافي ربح {net} {cur}', { p: 'ديسمبر', rev: '100,000', net: '20,000', cur: 'EGP' }, 'Company figures for ديسمبر: revenue 100,000 — net profit 20,000 EGP'],
  ['نقلات الشهر: {t} — إيراد {rev} — هامش {m}', { t: 40, rev: '80,000', m: '15%' }, 'Month trips: 40 — revenue 80,000 — margin 15%'],
  ['افتتاحي {a}٪ · حركة {b}٪', { a: '10', b: '2.5' }, 'Opening 10% · movement 2.5%'],
  ['اتفاقية {no}', { no: 'AGR-7' }, 'Agreement AGR-7'],
  ['أعتمد توزيع أرباح {m} بالحصص الحالية؟ السطور المعتمدة أو المصروفة ما بتتعدلش.', { m: 'ديسمبر' }, 'Approve the ديسمبر profit distribution with the current shares? Approved or paid lines are not edited.'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'ينتهي: ' + fmt(", "'نصيبي من أرباح ' +", "'أرقام الشركة لشهر ' +", "'نقلات الشهر: ' +", "'افتتاحي ' + STMO", "'اتفاقية ' + p.agreement_no", "'أعتمد توزيع أرباح ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
