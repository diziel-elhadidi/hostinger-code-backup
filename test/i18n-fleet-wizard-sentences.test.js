'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «معالج إضافة العربية وانتهاء الرخص»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-fleet-wizard-sentences.test.js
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
  ['منتهٍ من {n} يوم', { n: 3 }, 'Expired 3 days ago'],
  ['فاضل {n} يوم', { n: 12 }, '12 days left'],
  ['فاضل {n} يوم على الانتهاء — يفضل التجديد', { n: 5 }, '5 days to expiry — renewal advised'],
  ['ساري • فاضل {n} يوم', { n: 90 }, 'Valid • 90 days left'],
  ['زاوية {v}', { v: 'أمام' }, 'Angle أمام'],
  ['اترفعت صورة {v}', { v: 'أمام' }, 'Photo أمام uploaded'],
  ['أقرب انتهاء: {d}', { d: '2027-02-01' }, 'Nearest expiry: 2027-02-01'],
  ['خطوة {i} من {n} — {name}', { i: 2, n: 4, name: 'المستندات' }, 'Step 2 of 4 — المستندات'],
  ['لسه مااخترتش: {v}', { v: 'اللوحة' }, 'Not selected yet: اللوحة'],
  ['بيرفع المستند {i}/{n}…', { i: 1, n: 3 }, 'Uploading document 1/3…'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'منتهٍ من ' + Math.abs(n)", "'فاضل ' + n + ' يوم'", "note: 'زاوية ' + angle", "toast('اترفعت صورة ' + angle", "'أقرب انتهاء: ' + fmtDate", "'خطوة ' + (idx + 1)", "'لسه مااخترتش: ' +", "'بيرفع المستند ' + (i + 1)"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
