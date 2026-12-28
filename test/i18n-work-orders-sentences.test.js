'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «أوامر الشغل (تكاليف واعتماد)»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-work-orders-sentences.test.js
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
  [' · قطع الغيار: {p} · المصنعية: {l} · أخرى: {o}', { p: '100', l: '50', o: '10' }, ' · Parts: 100 · labour: 50 · other: 10'],
  [' · الإجمالي: {t} ج.م · اتفتح: {d}', { t: '160', d: '2026-12-01' }, ' · Total: 160 EGP · opened: 2026-12-01'],
  [' · اتعتمد: {d}', { d: '2026-12-03' }, ' · approved: 2026-12-03'],
  [' · سبب الإلغاء: {v}', { v: 'مكرر' }, ' · cancellation reason: مكرر'],
  ['الوصف: {v}', { v: 'تغيير زيت' }, 'Description: تغيير زيت'],
  ['{k} · اتفتح {d}', { k: 'صيانة', d: '2026-12-01' }, 'صيانة · opened 2026-12-01'],
  ['التكلفة {t} ج.م', { t: '160' }, 'Cost 160 EGP'],
  ['{n} ساعة', { n: 6 }, '6 hours'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
const big = 'الأوامر: {o} · مفتوح: {op} · مقفول: {cl} · إجمالي التكلفة: {c} ج.م · متوسط زمن الاعتماد: {h}';
ok(byAr.has(big) && !!byAr.get(big).en, 'قالب ملخّص الأوامر موجود بترجمته');
ok((trfEn ? trfEn(big, { o: 10, op: 3, cl: 7, c: '1,500', h: '6 hours' }) : '') === 'Orders: 10 · open: 3 · closed: 7 · total cost: 1,500 EGP · average approval time: 6 hours', 'ملخّص الأوامر بيتترجم كامل');
for (const o of ["' · قطع الغيار: ' +", "' · الإجمالي: ' +", "'الوصف: ' + r.description", "'التكلفة ' + fmtNum", "'الأوامر: ' + (rp.orders"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
