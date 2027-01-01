'use strict';
// ============================================================================
// I18N-SPLIT-STRINGS-1143 — قسم «المخزون والوقود»
// التيست بيشغّل trf الحقيقية بقاموس من i18n/catalog.json (الترجمة الفعلية).
//   node test/i18n-inventory-sentences.test.js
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
  ['فيه {n} دفعة معلّقة تحتاج مراجعة', { n: 1 }, '1 pending payment needs review'],
  ['فيه {n} دفعات معلّقة تحتاج مراجعة', { n: 4 }, '4 pending payments need review'],
  ['صنف جديد — {wh}', { wh: 'المخزن الرئيسي' }, 'New item — المخزن الرئيسي'],
  ['تنبيه: {item} وصل حد إعادة الطلب (الرصيد {stock})', { item: 'فلتر', stock: 3 }, 'Alert: فلتر reached its reorder point (balance 3)'],
  ['الرصيد الحالي: {stock} {unit}', { stock: 10, unit: 'لتر' }, 'Current balance: 10 لتر'],
  ['أكده {who}', { who: 'كريم' }, 'Confirmed by كريم'],
  ['سُجّلت التعبئة {code} واحتُسبت مصروفاً على الشاحنة', { code: 'F-9' }, 'Fill F-9 recorded and charged as a truck expense'],
  ['مصروف {v}', { v: '300' }, 'Expense 300'],
  ['تعذر قراءة الحالة: {err}', { err: 'timeout' }, 'Could not read the status: timeout'],
  ['✔ تم إنشاء النسخة: {v}', { v: 'bk-1' }, '✔ Backup created: bk-1'],
];
for (const [tpl, vars, want] of TPL) {
  ok(byAr.has(tpl) && !!byAr.get(tpl).en, 'القالب في القاموس بترجمته: ' + tpl);
  const got = trfEn ? trfEn(tpl, vars) : '';
  ok(got === want, 'إنجليزي كامل: ' + tpl, got);
  const ar = trfAr ? trfAr(tpl, vars) : '';
  ok(ar.indexOf('{') === -1, 'عربي بلا أقواس: ' + tpl, ar);
}
for (const o of ["'فيه ' + j.count", "modal('صنف جديد — ' +", "toast('تنبيه: ' + row.name", "'الرصيد الحالي: ' + row.stock", "t.confirmed_by ? 'أكده ' +", "toast('سُجّلت التعبئة ' +", "x.expense ? 'مصروف ' +", "'تعذر قراءة الحالة: ' +", "'✔ تم إنشاء النسخة: ' +"]) {
  ok(APP.indexOf(o) === -1, 'اللزق القديم اتشال: ' + o);
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
