'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «سيناريوهات الخزينة»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-scenario-sentences.test.js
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
  ['هيتحفظ بالإعدادات اللي على الشاشة دلوقتي: {sc} · تحصيل {p}%', { sc: 'متفائل', p: 85 }, 'Will save with the settings on screen now: متفائل · collection 85%'],
  ['صافي: {v}', { v: 'أحمد' }, 'Net: أحمد'],
  ['رصيد: {v}', { v: 'سامي' }, 'Balance: سامي'],
  ['الصافي: {net} · أقل رصيد: {min}', { net: '1,000', min: '200' }, 'Net: 1,000 · lowest balance: 200'],
  ['تفاصيل {label}', { label: 'مارس' }, 'Details مارس'],
  ['إيرادات متوقعة: {v}', { v: '50,000' }, 'Expected revenue: 50,000'],
  ['التزامات: {v}', { v: '30,000' }, 'Obligations: 30,000'],
  ['الصافي: {net} · الرصيد بعد الشهر: {bal}', { net: '20,000', bal: '35,000' }, 'Net: 20,000 · balance after the month: 35,000'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'هيتحفظ بالإعدادات اللي على الشاشة دلوقتي: ' +", "'صافي: ' +", "'رصيد: ' +", "'الصافي: ' + n(r.diff.net)", "modal('تفاصيل ' +", "'إيرادات متوقعة: ' +", "'التزامات: ' +", "'الصافي: ' + money(r.net)"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
