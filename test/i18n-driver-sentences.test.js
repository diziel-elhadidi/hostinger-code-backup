'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «شاشة السواق والمساعد»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-driver-sentences.test.js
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
  ['صورة الميزان — {v}', { v: 'تحميل' }, 'Scale photo — تحميل'],
  ['أضف {v}', { v: 'وزن' }, 'Add وزن'],
  ['مرفوع: {n} صورة — الإيصال مُسجّل.', { n: 2 }, 'Uploaded: 2 photos — the receipt is recorded.'],
  ['صور التحميل: {n} — إثبات التحميل متسجل.', { n: 3 }, 'Load photos: 3 — loading proof is recorded.'],
  ['وقت الوصول لنقطة التحميل: {v}', { v: '2026-12-28 09:15' }, 'Arrival time at the loading point: 2026-12-28 09:15'],
  ['تقبل الرحلة {code}؟', { code: 'OP-1' }, 'Accept trip OP-1?'],
  ['مصروف طريق — الرحلة {code}', { code: 'OP-1' }, 'Road expense — trip OP-1'],
  ['المالك: {v}', { v: 'سبب' }, 'Owner: سبب'],
  ['توقف السواق {who}؟ هيتسجل باسمك.', { who: 'حسن' }, 'Pause driver حسن? It will be recorded under your name.'],
  ['اتشغل {name}', { name: 'حسن' }, 'حسن is active'],
  ['اتوقف {name}', { name: 'حسن' }, 'حسن is paused'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'صورة الميزان — ' +", "'أضف ' + label", "('مرفوع: ' + t.pod", "('صور التحميل: ' +", "'وقت الوصول لنقطة التحميل: ' +", "'تقبل الرحلة ' +", "'مصروف طريق — الرحلة ' +", "'المالك: ' + (c.reason", "'توقف السواق ' +", "on ? 'اتشغل ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
