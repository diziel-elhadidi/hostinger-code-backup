// I18N-SPLIT-STRINGS-1143 — الدفعة الرابعة (مودال/فورم «طلب نقل»: ملخص المسودة والتكلفة):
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
  'التاريخ: {d}', 'طلب رقم {code} • {status}', 'إلى: {p}', 'الوزن: {w} طن', 'عدد العربيات: {n}',
  'الميعاد: {d}', 'المسافة بالطريق: {km} كم', 'المسافة بالطريق (تقدير): {km} كم',
  'المسافة المباشرة: {km} كم', 'المصروفات: {amt} (متضافة على إجمالي الطلب)',
  'مصروف الطريق: {km} كم × {per} ج.م/كم = {total} ج.م — بيتضاف على السعر لأنه غير شامل.',
];
for (const k of tpls) {
  t('القالب في الكود: ' + k.slice(0, 30), app.includes(k), k);
  t('له ترجمة: ' + k.slice(0, 30), has(k), k);
  const vars = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  t('الترجمة محتفظة بالمعاملات: ' + k.slice(0, 26), vars.every((v) => String(EN[k]).includes('{' + v + '}')), EN[k]);
}
// ممنوع نترجم نص بيتبعت للسيرفر كبيانات (ملاحظات/حالة) — دول لسه عربى عن قصد
t('ملاحظات الطلب لسه بيانات عربية (مش قالب ترجمة)', app.includes("'عهدة مطلوبة: ' + _cn"), 'notes');
for (const old of ["L.push('الوزن: ' + v(tons)", "'المسافة بالطريق: ' + fmtNum", "`طلب رقم ${draftCode}"]) {
  t('اللزق القديم اتشال: ' + old.slice(0, 34), !app.includes(old), old);
}
const S = require('../scripts/i18n-split-strings.js');
const chk = S.check();
t('الحارس: مفيش جديد', chk.ok, chk.fresh.slice(0, 3));
t('الحارس: نزل تحت ٢٠٦٤', chk.total < 2064, chk.total);
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
