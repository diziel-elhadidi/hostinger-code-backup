'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «حملات الدعوات» (روابط · تسجيلات · حد الإرسال)
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-invites-sentences.test.js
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
  ['روابط: {l} • تسجيلات: {s}', { l: 12, s: 5 }, 'Links: 12 • signups: 5'],
  [' • {d}', { d: '2026-12-01' }, ' • 2026-12-01'],
  ['فشل: {st}', { st: 500 }, 'Failed: 500'],
  ['فشل حفظ الرقم: {st}', { st: 400 }, 'Could not save the number: 400'],
  ['حد الإرسال النهاردة: {sent} من {cap} ({pct}%) — فاضل {left}', { sent: 40, cap: 100, pct: 40, left: 60 }, "Today's send limit: 40 of 100 (40%) — 60 left"],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'روابط: ' + fmtNum", "'فشل: ' + r.status", "'فشل حفظ الرقم: ' + r.status", "'حد الإرسال النهاردة: ' + fmtNum"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
