'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — دفعة «متفرقة ٤» (٢٦ جملة: إثباتات · دفعات · بالتات)
//   node test/i18n-misc-batch4-sentences.test.js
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
  ['اتعمل طلب {v}'],
  ['اترفض: {v}'],
  ['عند المنافس: {v}'],
  ['افتح الإثبات: {v}'],
  ['إثبات جديد: {v}'],
  ['يهم: {v}'],
  ['مرفوض: {v}'],
  ['تسجيل مصروف على {v}'],
  [' · عدد الجداول: {v}'],
  ['✖ فشلت النسخة: {v}'],
  ['اتعملت دفعة {v}'],
  ['أُرسلت إلى {v}'],
  [' · ملاحظة: {v}'],
  ['البوابة: {v}'],
  ['نص دفعة {v}'],
  ['دفعة مراجعة {v}'],
  [' · أولوية الإسناد {v}'],
  [' · محاولات فاشلة في آخر ١٥ دقيقة: {v}'],
  ['قيمة السر — {v}'],
  ['درجة {v}'],
  ['اتعتمد الشحن {v}'],
  ['اترفض الشحن {v}'],
  ['خلع إطار {v}'],
  ['اشتراك في {v}'],
  ['خروج بالتة {v}'],
  ['رجوع بالتة {v}'],
  ['بالتة {v}'],
  [' · عند: {v}'],
];
for (const [tpl] of TPL) {
  const e = byAr.get(tpl);
  ok(!!e && !!e.en, 'القالب في القاموس بترجمته: ' + tpl);
  if (!e) continue;
  ok(vars(e.en) === vars(tpl), 'نفس المتغيّرات: ' + tpl, vars(e.en));
  const got = trfEn ? trfEn(tpl, { v: 'X' }) : '';
  ok(got.indexOf('X') > -1 && got.indexOf('{') === -1, 'إنجليزي: القيمة اتحقنت: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, { v: 'X' }) : '';
  ok(ar.indexOf('X') > -1 && ar.indexOf('{') === -1, 'عربي: القيمة اتحقنت: ' + tpl, ar);
}
for (const o of ["'اتعمل طلب ' +", "'اترفض: ' +", "'عند المنافس: ' +", "'افتح الإثبات: ' +", "'إثبات جديد: ' +", "'البوابة: ' +", "'دفعة مراجعة ' +", "'قيمة السر — ' +", "'خلع إطار ' +", "'بالتة ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
