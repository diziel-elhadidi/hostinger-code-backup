'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ١» (١٥ جملة في شاشات مختلفة)
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-misc-batch1-sentences.test.js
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
  ['تغيّر اسم المستخدم إلى {v}', { v: 'karim' }, 'Username changed to karim'],
  ['اتقفل: {v}', { v: 'الحساب' }, 'Locked: الحساب'],
  ['الخريطة غير متاحة: {v}', { v: 'timeout' }, 'Map unavailable: timeout'],
  ['اعتمده {v}', { v: 'كريم' }, 'Approved by كريم'],
  ['تعديل الطلب {v}', { v: 'F-1' }, 'Edit request F-1'],
  ['طلب تعديل على {v}', { v: 'OP-2' }, 'Change request on OP-2'],
  [' · ناقصة البيانات: {v}', { v: 3 }, ' · missing data: 3'],
  ['تصدير شهر {v}', { v: '2026-12' }, 'Export month 2026-12'],
  ['معاينة الاسترجاع: {v}', { v: 'bk.tar' }, 'Restore preview: bk.tar'],
  ['القرار المرجعي (إجباري): {v}', { v: 'موافق' }, 'Reference decision (required): موافق'],
  ['نسخ: {v}', { v: 'الرئيسي' }, 'Copy: الرئيسي'],
  ['فشلت: {v}', { v: 'خطأ' }, 'Failed: خطأ'],
  ['المسار الثابت للقاعدة القديمة (قراءة فقط): {v}', { v: '/data/old.db' }, 'Legacy database fixed path (read only): /data/old.db'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
// كل قالب في الدفعة له ترجمة بنفس المتغيّر
const vars = (t) => (String(t).match(/\{\w+\}/g) || []).join(',');
for (const [tpl] of TPL) { const e = byAr.get(tpl); if (e) ok(vars(e.en || '') === vars(tpl), 'نفس المتغيّرات في الإنجليزي: ' + tpl, vars(e.en || '')); }
for (const o of ["'تغيّر اسم المستخدم إلى ' +", "'الخريطة غير متاحة: ' +", "'اعتمده ' +", "'تعديل الطلب ' +", "'طلب تعديل على ' +", "'تصدير شهر ' +", "'معاينة الاسترجاع: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
