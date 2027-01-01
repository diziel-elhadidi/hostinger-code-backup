// I18N-SPLIT-STRINGS-1143 — الدفعة الأولى (شاشة العميل #/home):
// كل نص كان ملزوق بقى قالب واحد بمعاملات + مدخل إنجليزي، والحارس نزل بالقايمة.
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
  'الجدارة الائتمانية الحالية: {n} جنيه',
  'مدة السداد: {n} يوم',
  'الإقرار ساري — موقّع في {d} على حد {n} جنيه و{m} يوم',
  'الدعوات والربط ({n})',
  'عربياتي وتعيين الوكيل ({n})',
  'طلب تغيير الوكيل ({n})',
  'نسبة الوكيل على رحلاتك ({n})',
  'شاحنة {plate}',
  'أهلًا ⁨{name}⁩، عندك {n} على الطريق الآن.',
  'أهلًا ⁨{name}⁩، لا توجد رحلات جارية الآن.',
  'عندك {n} على الطريق الآن.',
  'طلباتي ({n})',
  'وصلك عروض أسعار على {n} طلبات.',
  'فيه {n} طلبات عروض أسعار مستنية ردّك.',
  'فيه {n} رحلات مستنية موافقتك على السيارة.',
  'عرض المزيد ({n} فاضل)',
  'آخر تحديث {t}',
  '{n} على الخريطة. اضغط على الشاحنة للتفاصيل.',
];
// ١) كل قالب في الكود فعلًا (مش في الكتالوج وبس)
for (const k of tpls) {
  t('القالب مستخدم في الكود: ' + k.slice(0, 34), app.includes(k), k);
  t('القالب له ترجمة إنجليزية: ' + k.slice(0, 34), has(k), k);
  // ٢) الإنجليزي محتفظ بكل معاملات العربي
  const vars = [...k.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const en = String(EN[k]);
  t('الترجمة محتفظة بالمعاملات: ' + k.slice(0, 30), vars.every((v) => en.includes('{' + v + '}')), en);
}
// ٣) اللزق القديم اتشال من الكود
for (const old of ["'الجدارة الائتمانية الحالي: ' +", "'مدة السداد: ' +", "'طلباتي (' +", "x.plate ? 'شاحنة ' + x.plate", "`عرض المزيد (${rows.length - shown.length} فاضل)`"]) {
  t('اللزق القديم اتشال: ' + old.slice(0, 40), !app.includes(old), old);
}
// ٤) الحارس نفسه: القايمة نزلت (مفيش جديد + فيه متشال)
const S = require('../scripts/i18n-split-strings.js');
const chk = S.check();
t('الحارس: مفيش نصوص ملزوقة جديدة', chk.ok, chk.fresh.slice(0, 3));
t('الحارس: الإجمالي نزل تحت ٢٠٩٩', chk.total < 2099, chk.total);

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
