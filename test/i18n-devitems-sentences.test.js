'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «بنود التطوير والتطبيقات»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-devitems-sentences.test.js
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
  ['جديد {n}', { n: 4 }, 'New 4'],
  ['الوكيل: {agent} • المسؤول: {human}', { agent: 'AG-1', human: 'كريم' }, 'Agent: AG-1 • owner: كريم'],
  ['الشاشة: {v}', { v: 'الطلبات' }, 'Screen: الطلبات'],
  ['المسؤول: {v}', { v: 'بدون مسؤول' }, 'Owner: بدون مسؤول'],
  ['دليل {a}/{b}', { a: 3, b: 5 }, 'Proof 3/5'],
  ['الاستحقاق {d}', { d: '2027-01-01' }, 'Due 2027-01-01'],
  ['مرحلة {v}', { v: 'البناء' }, 'Phase البناء'],
  ['بنود التطوير {n}', { n: 20 }, 'Dev items 20'],
  ['تعذر تحميل بنود التطوير: {err}', { err: 'timeout' }, 'Could not load dev items: timeout'],
  ['تعذر تحميل التطبيقات: {err}', { err: '500' }, 'Could not load the apps: 500'],
  ['APK {size} ميجا • {at}', { size: 24.5, at: '2026-12-20' }, 'APK 24.5 MB • 2026-12-20'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'جديد ' + nw", "'الوكيل: ' +", "'دليل ' + (r.proofs_ok", "'الاستحقاق ' + fmtDate", "'مرحلة ' + txt", "'بنود التطوير ' + rows.length", "'تعذر تحميل بنود التطوير: ' +", "'تعذر تحميل التطبيقات: ' +", "'APK ' + a2.apk.size_mb"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
