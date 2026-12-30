'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «أدوات الإدارة (أسرار · طلبات مجمّعة · تذكير سداد)»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-admin-tools-sentences.test.js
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
  ['أسرار مخزنة نص عادي (مش مشفرة): {v}', { v: 'KEY1، KEY2' }, 'Secrets stored in plain text (not encrypted): KEY1، KEY2'],
  ['أسرار من غير تصنيف: {v}', { v: 'X' }, 'Unclassified secrets: X'],
  ['اتحفظ {a} طلب · اترفض {b}', { a: 7, b: 2 }, 'Saved 7 orders · rejected 2'],
  ['احفظ {n} صف سليم', { n: '12' }, 'Save 12 valid rows'],
  ['تذكير السداد — {who}', { who: 'شركة النيل' }, 'Payment reminder — شركة النيل'],
  ['درجة {t}', { t: 15 }, 'Tier 15'],
  ['الدرجات: {tiers} يوم · مستحقات: {cnt} · وصلت درجة تذكير: {hit}', { tiers: '7 / 15 / 30', cnt: 9, hit: 4 }, 'Tiers: 7 / 15 / 30 days · receivables: 9 · reached reminder tier: 4'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'أسرار مخزنة نص عادي (مش مشفرة): ' +", "'أسرار من غير تصنيف: ' +", "toast('اتحفظ ' +", "'احفظ ' + fmtNum", "modal('تذكير السداد — ' +", "dzBadge('درجة ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
