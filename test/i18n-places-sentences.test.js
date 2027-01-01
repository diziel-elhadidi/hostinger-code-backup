'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «الأطراف والأماكن»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-places-sentences.test.js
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
  ['تليفون: {v}', { v: '0100' }, 'Phone: 0100'],
  [' • بريد: {v}', { v: 'a@b.c' }, ' • email: a@b.c'],
  [' • المسؤول: {v}', { v: 'كريم' }, ' • contact: كريم'],
  ['الإشعار ماحصلش: {err}', { err: 'timeout' }, 'Notification failed: timeout'],
  ['تعديل — {code}', { code: 'X-1' }, 'Edit — X-1'],
  ['{n} مكان · صفحة {p} من {t}', { n: 40, p: 2, t: 5 }, '40 places · page 2 of 5'],
  ['تعديل مكان — {code}', { code: 'PL-1' }, 'Edit place — PL-1'],
  ['مستندات {v}', { v: 'الإسكندرية' }, 'Documents الإسكندرية'],
  ['{local} محلي · {remote} ريموت · {eq}', { local: '1', remote: '1', eq: '✓' }, '1 local · 1 remote · ✓'],
  ['غير متاح — {why}', { why: 'السيرفر مش بيرد' }, 'Not available — السيرفر مش بيرد'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'تليفون: ' +", "' • بريد: ' +", "' • المسؤول: ' +", "'الإشعار ماحصلش: ' +", ": 'تعديل — ' + row.code", "list.length + ' مكان · صفحة ' +", ": 'تعديل مكان — ' + pl.code", "'مستندات ' + (pl.name"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
