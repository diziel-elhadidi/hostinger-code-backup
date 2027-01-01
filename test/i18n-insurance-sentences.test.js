'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «الإخطارات التأمينية»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-insurance-sentences.test.js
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
  ['اتسلّمت {d}', { d: '01/12/2026' }, 'Delivered 01/12/2026'],
  ['سبب الظهور: {v}', { v: 'تأخير' }, 'Shown because: تأخير'],
  ['{no} · {st} · مهلة الإخطار {d}', { no: 'INS-1', st: 'مفتوح', d: '05/12/2026' }, 'INS-1 · مفتوح · notice deadline 05/12/2026'],
  ['ناقص: {v}', { v: 'صورة، تقرير' }, 'Missing: صورة، تقرير'],
  ['القرار: {note}', { note: 'مقبول' }, 'Decision: مقبول'],
  [' — {who}', { who: 'منى' }, ' — منى'],
  [' · اتخطرت {d}', { d: '03/12/2026' }, ' · notified 03/12/2026'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'اتسلّمت ' + dzDmy", "'سبب الظهور: ' +", "c.number + ' · ' + c.status + ' · مهلة الإخطار ' +", "'ناقص: ' + c.missing", "'القرار: ' + c.decision_note"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
