'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «شاشات التشخيص/الاستيراد» (بلا حالة · أعمدة)
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-diagnostics-sentences.test.js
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
  ['بلا حالة {n}', { n: 4 }, 'No status 4'],
  ['أعمدة متجاهلة: {v}', { v: 'x، y' }, 'Ignored columns: x، y'],
  ['الحد القانوني: {t} طن', { t: 24 }, 'Legal limit: 24 tons'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
const long = 'السطر الأول عناوين الأعمدة بنفس أسماء الحقول (أو المفتاح). الأعمدة المسموحة: {v}';
ok(byAr.has(long) && !!byAr.get(long).en, 'قالب الأعمدة المسموحة موجود بترجمته');
ok((trfEn ? trfEn(long, { v: 'a، b' }) : '') === 'The first row is column headers matching field names (or keys). Allowed columns: a، b', 'قالب الأعمدة بيتترجم كامل');
for (const o of ["'بلا حالة ' + gap", "'أعمدة متجاهلة: ' +", "'الحد القانوني: ' + cfg.tons", "'السطر الأول عناوين الأعمدة بنفس أسماء الحقول (أو المفتاح). الأعمدة المسموحة: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
