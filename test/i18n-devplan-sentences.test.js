'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «خطة التطوير»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-devplan-sentences.test.js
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
  ['سجل تعديلات {no}: {title}', { no: 'P-1', title: 'الشاشات' }, 'Edit history P-1: الشاشات'],
  ['تعديل بند {no}', { no: 'P-2' }, 'Edit item P-2'],
  ['بند جديد في: {name}', { name: 'التشغيل' }, 'New item in: التشغيل'],
  ['توثيق: {v}', { v: 'غير موثق' }, 'Documentation: غير موثق'],
  ['الجزء {p}: {name}', { p: 2, name: 'المرحلة ٣' }, 'Part 2: المرحلة ٣'],
  ['قسم: {v}', { v: 'المالية' }, 'Department: المالية'],
  ['شغالين على {n} بند، أهمها: {list}', { n: 5, list: 'أ، ب' }, 'Working on 5 items, top: أ، ب'],
  ['خلصنا {d} بند من {t}، وفاضل {w} جاري و{n} جاي و{df} مؤجل.', { d: 10, t: 20, w: 4, n: 3, df: 3 }, 'Finished 10 of 20 items; 4 in progress, 3 next, 3 deferred.'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'سجل تعديلات ' +", "'تعديل بند ' +", "'بند جديد في: ' +", "'توثيق: ' +", "'الجزء ' + p +", "pRow('قسم: ' +", "'شغالين على ' +", "'خلصنا ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
