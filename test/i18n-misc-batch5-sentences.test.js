'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ٥» (١٥ جملة: رحلة · مشاركة · تنبيهات · حذف حساب · محاور)
//   node test/i18n-misc-batch5-sentences.test.js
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
const vars = (t) => (String(t).match(/\{\w+\}/g) || []).join(',');
const TPL = [
  ['رحلة {v1}'],
  ['من {v1} إلى {v2}'],
  ['من {v1}'],
  ['⚠ تنبيه: {v1} (اضغط للتفاصيل)'],
  ['🔴 تنبيه: مفتاح التقارير المالية شغال على التيست — بيانات حقيقية مكشوفة دلوقتي. هيقفل لوحده خلال {v1} دقيقة تقريباً (اضغط للإيقاف الآن)'],
  ['الدور: {v1}'],
  ['مَن قبل {v1} ({v2})'],
  ['بدأت المشاركة · {v1} — {v2}'],
  ['سُجّل طلب حذف حسابك — التنفيذ يوم {v1}'],
  ['مش هنقدر ننفذ الحذف دلوقتي: {v1}'],
  ['اتفحص {v1} طلب — اتنفذ {v2} · تأجل {v3} · تم التخطي {v4}'],
  ['الشاحنة {v1} ليس في قائمة الشاحنات.'],
  ['الشاحنة {v1} ملهاش تكوين محاور — بتتحسب على الحد الافتراضي من الإعدادات، وده تحذير مسجّل مش رفض. '],
  [' من {v1} خطوة · أول ٣٠ دقيقة {v2}/{v3}'],
  ['بدأه {v1} · {v2}'],

];
for (const [tpl] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  if (!e) continue;
  ok(vars(e.en) === vars(tpl), 'نفس المتغيّرات: ' + tpl, vars(e.en));
  const got = trfEn ? trfEn(tpl, { v1: 'X1', v2: 'X2', v3: 'X3', v4: 'X4' }) : '';
  ok(got.indexOf('X1') > -1 && got.indexOf('{') === -1, 'إنجليزي: القيم اتحقنت: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, { v1: 'X1', v2: 'X2', v3: 'X3', v4: 'X4' }) : '';
  ok(ar.indexOf('X1') > -1 && ar.indexOf('{') === -1, 'عربي: القيم اتحقنت: ' + tpl, ar);
}
for (const o of ["'الدور: ' +", "'بدأت المشاركة · ' +", "'سُجّل طلب حذف حسابك — التنفيذ يوم ' +", "'مش هنقدر ننفذ الحذف دلوقتي: ' +", "'بدأه ' +", "'مَن قبل ' +", "'اتفحص ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
