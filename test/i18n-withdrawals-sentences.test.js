'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «سحوبات الشركاء»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-withdrawals-sentences.test.js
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
  ['صرف سحب — {code}', { code: 'W-1' }, 'Withdrawal payout — W-1'],
  ['حركة الشريك — {who}', { who: 'كريم' }, 'Partner movement — كريم'],
  ['مرجع {v}', { v: 'TRX-9' }, 'Ref TRX-9'],
  [' · صرف: {v}', { v: 'منى' }, ' · paid by: منى'],
  ['اعتماد سحب {code} بمبلغ {amt} {cur} للشريك {who}؟', { code: 'W-1', amt: '5,000', cur: 'EGP', who: 'كريم' }, 'Approve withdrawal W-1 of 5,000 EGP for partner كريم?'],
  ['سبب إلغاء السحب {code}', { code: 'W-1' }, 'Reason for cancelling withdrawal W-1'],
  ['أوزع أرباح {m} على الشركاء بالحصص الحالية وأحوّلها للخزنة؟', { m: 'ديسمبر' }, 'Distribute ديسمبر profit to partners with current shares and move it to the treasury?'],
  ['توزيع {p} — صافي الربح {net}', { p: 'ديسمبر', net: '30,000' }, 'Distribution ديسمبر — net profit 30,000'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["modal('صرف سحب — ' +", "modal('حركة الشريك — ' +", "w.ref_no ? 'مرجع ' +", "'اعتماد سحب ' +", "'سبب إلغاء السحب ' +", "'أوزع أرباح ' +", "'توزيع ' + r.figures.period"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
