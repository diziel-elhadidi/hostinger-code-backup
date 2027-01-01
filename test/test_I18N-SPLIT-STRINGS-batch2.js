// I18N-SPLIT-STRINGS-1143 — الدفعة التانية (كشف الحساب والسداد والبوليصة على #/home):
// نصوص كانت ملزوقة بقت قوالب بمعاملات + لها ترجمة، والحارس نزل بالقايمة.
const fs = require('fs');
const path = require('path');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8'))(win);
const EN = win.I18N_EN;
const has = (s) => Object.prototype.hasOwnProperty.call(EN, s) && String(EN[s]).trim() !== '';

let pass = 0, fail = 0;
const t = (n, ok, v) => { if (ok) pass++; else { fail++; console.log('FAIL ' + n + ' → ' + JSON.stringify(v)); } };

const tpls = [
  'إصدار {v}', 'كود التحقق {c}', 'نسخة {v}', '(جزء من {total})',
  'المبلغ أكبر من المتبقي ({amt}) — عدّل المبلغ.', 'مرجع {r}', 'سبب الرفض: {why}',
  '{n} شهر', 'طريقة الدفع المحفوظة ({m}) مش متاحة لحسابك دلوقتي.',
  'بوليصة {no}', 'بوليصة الشحن {no}',
];
for (const k of tpls) {
  t('القالب مستخدم في الكود: ' + k.slice(0, 32), app.includes(k), k);
  t('له ترجمة إنجليزية: ' + k.slice(0, 32), has(k), k);
  const vars = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  t('الترجمة محتفظة بالمعاملات: ' + k.slice(0, 28), vars.every((v) => String(EN[k]).includes('{' + v + '}')), EN[k]);
}
for (const old of ["'إصدار ' + m.version", "'كود التحقق ' + m.verify_code", "'نسخة ' + b.version", "'سبب الرفض: ' + r.reject_reason", "pl.tenor + ' شهر'"]) {
  t('اللزق القديم اتشال: ' + old.slice(0, 34), !app.includes(old), old);
}
const S = require('../scripts/i18n-split-strings.js');
const chk = S.check();
t('الحارس: مفيش جديد', chk.ok, chk.fresh.slice(0, 3));
t('الحارس: الإجمالي نزل تحت ٢٠٨٢', chk.total < 2082, chk.total);
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
