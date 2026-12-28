'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «الصيانة» (أكبر شاشة في app.js)
//
// ١١ لزقة اتحوّلت لقالب واحد: حالة الصيانة · العداد الحالي (+ كم) · « · مستحق » ·
// «كل … · آخر … · تاريخ» · «الجاية » · تسجيل صيانة · العداد · رأس أمر الشغل ·
// «النوع · الورشة · العداد». التيست بيشغّل trf بقاموس من i18n/catalog.json.
//   node test/i18n-maintenance-sentences.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const byAr = new Map();
for (const v of Object.values(CAT.entries)) if (v && v.ar) byAr.set(v.ar, v);
const EN = {};
for (const [ar, v] of byAr) EN[ar] = v.en || ar;

const m = APP.match(/function trf\(tpl, vars\) \{[\s\S]*?\n\}/);
const make = (dict) => (m ? new Function('tr', m[0] + '\nreturn trf;')((s) => (dict[s] === undefined ? s : dict[s])) : null);
const trfEn = make(EN), trfAr = make((s) => s);

const TPL = [
  ['حالة الصيانة — {code}', { code: 'TRK-1' }, 'Maintenance status — TRK-1'],
  ['العداد الحالي: {odo}', { odo: '125,400 km' }, 'Current odometer: 125,400 km'],
  ['{n} كم', { n: '1,200' }, '1,200 km'],
  [' · مستحق: {v}', { v: 'زيت · فرامل' }, ' · due: زيت · فرامل'],
  ['كل {km} · آخر {last} · {d}', { km: '10,000', last: '9,500', d: '2026-11-01' }, 'Every 10,000 · last 9,500 · 2026-11-01'],
  ['الجاية {km}', { km: '19,500' }, 'Next 19,500'],
  ['تسجيل صيانة — {code}', { code: 'TRK-1' }, 'Log maintenance — TRK-1'],
  ['العداد: {odo}', { odo: '88,000 km' }, 'Odometer: 88,000 km'],
  ['أمر {code} — {truck} · {st}', { code: 'WO-7', truck: 'TRK-1', st: 'مفتوح' }, 'Order WO-7 — TRK-1 · مفتوح'],
  ['النوع: {k} · الورشة: {v} · العداد: {o}', { k: 'زيت', v: 'ورشة النور', o: '90,000 km' }, 'Type: زيت · Workshop: ورشة النور · Odometer: 90,000 km'],
];

for (const [tpl, vars, want] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}

for (const o of ["'حالة الصيانة — ' + code", "'العداد الحالي: ' +", "'كل ' + fmtNum(r.interval_km)", "'الجاية ' +", "'تسجيل صيانة — ' + code", "'العداد: ' + (s.odo_km", "'أمر ' + (r.code || code)", "'النوع: ' + (r.kind || '—')"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
