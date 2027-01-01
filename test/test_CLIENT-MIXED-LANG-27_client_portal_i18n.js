// CLIENT-MIXED-LANG-27 — العشرة اللي QA شافها عربي في الوضع الإنجليزي.
// التيست بياخد كل نص من الكود نفسه (مش قايمة مكتوبة بإيدي) ويتحقق إن له مدخل
// إنجليزي في الكتالوج اللي الصفحة بتقراه، وإن النصوص الجديدة فصحى مش عامية.
const fs = require('fs');
const path = require('path');

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8'))(win);
const EN = win.I18N_EN;
const has = (s) => Object.prototype.hasOwnProperty.call(EN, s) && String(EN[s]).trim() !== '';

let pass = 0, fail = 0;
const t = (n, ok, v) => { if (ok) pass++; else { fail++; console.log('FAIL ' + n + ' → ' + JSON.stringify(v)); } };
const one = (re, name) => {
  const m = re.exec(app);
  t('موجود في الكود: ' + name, !!m, name);
  return m ? m[1] : null;
};

// ١) القايمة الجانبية: خطط النقل المتعاقدة
const nav = one(/NAV\.push\(\['contractplans', '([^']+)'\]\)/, 'NAV contractplans');
if (nav) t('NAV له مدخل إنجليزي', has(nav), nav);

// ٢) الباراجراف الترحيبي
const hello = one(/trf\('(أهلًا[^']*)'/, 'greeting');
if (hello) {
  t('الترحيب له مدخل إنجليزي', has(hello), hello);
  t('الترحيب فيه {name}', hello.includes('{name}'), hello);
  t('الترحيب فصحى (مفيش «ابعت»)', !/ابعت/.test(hello), hello);
}

// ٣ و٤) كارتا النقل المحلي والطلبات المتعددة
const typesBlock = one(/const types = \[(.*?)\];/s, 'types');
if (typesBlock) {
  const items = [...typesBlock.matchAll(/'([^']*[\u0600-\u06FF][^']*)'/g)].map((m) => m[1]);
  for (const s of items) t('كارت له مدخل إنجليزي: ' + s.slice(0, 30), has(s), s);
  t('مفيش «جوّه» في الكروت', !typesBlock.includes('جوّه'), 'جوّه');
  t('مفيش «أكتر» في الكروت', !typesBlock.includes('أكتر'), 'أكتر');
}

// ٥) عنوان مودال «طلب جديد» — نص واحد بمعاملات، مش لزق
const title = one(/trf\('(طلب نقل جديد — [^']*)'/, 'modal title');
if (title) {
  t('عنوان المودال له مدخل إنجليزي', has(title), title);
  t('عنوان المودال فيه {step} و{n} و{m}', ['{step}', '{n}', '{m}'].every((p) => title.includes(p)), title);
  t('العنوان الإنجليزي محتفظ بالمعاملات', ['{step}', '{n}', '{m}'].every((p) => String(EN[title]).includes(p)), EN[title]);
}

// ٦-٩) تابات الطلب الستة
const steps = one(/const REQ_STEPS = \[([^\]]*)\];/, 'REQ_STEPS');
if (steps) {
  const arr = [...steps.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  t('REQ_STEPS ستة', arr.length === 6, arr.length);
  for (const s of arr) t('تاب له مدخل إنجليزي: ' + s, has(s), s);
}

// ١٠) شريط المسافة والزمن التقديري
const strip = one(/trf\('(المسافة \{km\} كم · [^']*)'/, 'distance strip');   // الشريط بالتحديد، مش أي نص بيبدأ بـ«المسافة»
if (strip) {
  t('شريط المسافة له مدخل إنجليزي', has(strip), strip);
  t('الشريط فيه {km} و{h}', ['{km}', '{h}'].every((p) => strip.includes(p)), strip);
  t('الشريط الإنجليزي محتفظ بالمعاملات', ['{km}', '{h}'].every((p) => String(EN[strip]).includes(p)), EN[strip]);
  t('الشريط مش لزق نص إنجليزي في الكود', !/Distance/.test(app), 'Distance');
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
