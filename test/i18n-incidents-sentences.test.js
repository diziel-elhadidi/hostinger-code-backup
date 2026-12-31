'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «الحوادث والمطالبات والمحاور»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-incidents-sentences.test.js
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
  ['أمر صيانة {code} على العربية {truck}', { code: 'WO-3', truck: 'TRK-1' }, 'Maintenance order WO-3 on truck TRK-1'],
  ['اتقيدت المطالبة {no} بانتظار اعتماد الحسابات', { no: 'GL-77' }, 'Claim GL-77 recorded, awaiting accounts approval'],
  ['المطالبة متقيدة في الحسابات: {v}', { v: 'GL-77' }, 'Claim recorded in accounts: GL-77'],
  ['السماح: {p}% — بدون رسوم. ', { p: 5 }, 'Allowance: 5% — no fees. '],
  ['فوق {p}% — مخالفة قانون المرور 50–200 جنيه + منع من الكباري. ', { p: 30 }, 'Above 30% — traffic law violation 50–200 EGP + banned from bridges. '],
  ['حد من الإعدادات: {t} طن', { t: 24 }, 'Limit from settings: 24 tons'],
  ['حد مشتق من {a} محاور: {t} طن', { a: 4, t: 26 }, 'Limit derived from 4 axles: 26 tons'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["toast('أمر صيانة ' +", "toast('اتقيدت المطالبة ' +", "'المطالبة متقيدة في الحسابات: ' +", "'السماح: ' +", "'فوق ' + pv('block_pct'", "? 'حد من الإعدادات: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
