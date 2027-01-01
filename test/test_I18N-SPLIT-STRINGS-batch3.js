// I18N-SPLIT-STRINGS-1143 — الدفعة التالتة (قايمة الطلبات #/requests والعربيات):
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
  'تم تنفيذ {n} رحلة', 'مطلوب {n} شاحنة', 'السعر ({cur}) *',
  'تقبل السعر المعروض {amt} للشاحنة على رحلة {trip}؟', 'تقبل سعر العميل {amt} للشاحنة على {trip}؟',
  'آخر ميعاد للرد: {at} ({left})', 'شاحنات: {n}', 'متاح من {d}', 'صلاحية العرض حتى {d}',
  'اقتراحات الوكلاء على عربياتك ({n} مستنية قرارك)', 'عربياتي ({n})',
];
for (const k of tpls) {
  t('القالب في الكود: ' + k.slice(0, 30), app.includes(k), k);
  t('له ترجمة: ' + k.slice(0, 30), has(k), k);
  const vars = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  t('الترجمة محتفظة بالمعاملات: ' + k.slice(0, 26), vars.every((v) => String(EN[k]).includes('{' + v + '}')), EN[k]);
}
for (const old of ["`تم تنفيذ ${x.trips} رحلة`", "'صلاحية العرض حتى ' + fmtDate", "'اقتراحات الوكلاء على عربياتك (' +"]) {
  t('اللزق القديم اتشال: ' + old.slice(0, 34), !app.includes(old), old);
}
const S = require('../scripts/i18n-split-strings.js');
const chk = S.check();
t('الحارس: مفيش جديد', chk.ok, chk.fresh.slice(0, 3));
t('الحارس: نزل تحت ٢٠٧٦', chk.total < 2076, chk.total);
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
