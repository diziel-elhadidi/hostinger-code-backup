'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «البوردات والمشاريع»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-boards-sentences.test.js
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
  ['وصلت لآخر {t}', { t: 50 }, 'Reached the end of 50'],
  ['معروض {s} من {t}', { s: 20, t: 50 }, 'Showing 20 of 50'],
  ['إضافة في عمود {v}', { v: 'جديد' }, 'Add in column جديد'],
  ['المكتمل {d} من {t}', { d: 3, t: 9 }, 'Completed 3 of 9'],
  [' · معروض {s}', { s: 5 }, ' · showing 5'],
  ['حالات مش ليها عمود في البورد: {v}', { v: '«x» ×2' }, 'Statuses with no board column: «x» ×2'],
  ['مجموع الأعمدة {a} لا يساوي الصفوف المعروضة {b}', { a: 12, b: 10 }, 'Column total 12 does not match displayed rows 10'],
  ['تعديل المشروع — {name}', { name: 'برج' }, 'Edit project — برج'],
  ['سُجّل الدليل على {code}', { code: 'T-5' }, 'Proof recorded on T-5'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'وصلت لآخر ' +", "'معروض ' + shown", "'إضافة في عمود ' +", "(`المكتمل ${done}", "'حالات مش ليها عمود في البورد: ' +", "'مجموع الأعمدة ' +", "'تعديل المشروع — ' +", "'سُجّل الدليل على ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
