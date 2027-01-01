'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «النسخ الاحتياطي + أوزان البنود»
//
// ٦ لزقات اتحوّلت لقالب واحد: رفض اختيار المجلد · تعذر إنشاء المجلد · كلمة سر
// ضعيفة · «الهاش مطابق للسيرفر » · «المرحلة » · سطر «البنود · متوسط · آخر تعديل».
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-backup-weights-sentences.test.js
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
  ['تعذر إنشاء المجلد: {err}', { err: 'EACCES' }, 'Could not create the folder: EACCES'],
  ['كلمة السر ضعيفة: {why}', { why: 'أقل من ١٢ حرف' }, 'Weak password: أقل من ١٢ حرف'],
  ['الهاش مطابق للسيرفر {sha}', { sha: 'a1b2c3d4e5f6' }, 'Hash matches the server a1b2c3d4e5f6'],
  ['المرحلة {no}', { no: 3 }, 'Phase 3'],
  ['البنود: {n} · متوسط الأولوية: {avg} · آخر تعديل: {at}', { n: 24, avg: '3.5', at: '2026-12-28' }, 'Items: 24 · average priority: 3.5 · last edited: 2026-12-28'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
ok(byAr.has('المتصفح رفض اختيار المجلد: {err}. إذا اخترت مجلد النظام (مثل Desktop أو Documents) فاختر مجلداً فرعياً بداخله.'), 'قالب رسالة رفض المتصفح موجود');
for (const o of ["'تعذر إنشاء المجلد: ' +", "'كلمة السر ضعيفة: ' +", "'الهاش مطابق للسيرفر ' +", "'المرحلة ' + no", "'البنود: ' + wts.items"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
