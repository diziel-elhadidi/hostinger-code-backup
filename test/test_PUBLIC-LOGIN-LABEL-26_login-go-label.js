// PUBLIC-LOGIN-LABEL-26 — زرار الدخول الرئيسي في صفحة #/login.
// بيتشغّل بـnode لوحده (من غير jsdom): بيقرا كتالوج الإنجليزي الحقيقي اللي
// الصفحة بتستخدمه، وبيتحقق من النص اللي المستخدم بيشوفه في كل خطوة.
const fs = require('fs');
const path = require('path');
const loginGoLabel = require('../public/login-go-label.js');

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
const win = {};
new Function('window', src)(win);                 // الملف بيعرّف window.I18N_EN
const EN = win.I18N_EN;

const en = (s) => (Object.prototype.hasOwnProperty.call(EN, s) ? EN[s] : s);
const ar = (s) => s;

let pass = 0, fail = 0;
const t = (name, cond, got) => { if (cond) { pass++; } else { fail++; console.log('FAIL ' + name + ' → ' + JSON.stringify(got)); } };

// ١) العربي: خطوات الدخول «دخول» — كانت «متابعة»
for (const stage of ['', 'otp', 'totp']) {
  const v = loginGoLabel(stage, ar);
  t('ar login stage ' + JSON.stringify(stage), v === 'دخول', v);
}
// ٢) الإنجليزي: «Sign in» — كانت بتطلع «follow-up» من الكتالوج
for (const stage of ['', 'otp', 'totp']) {
  const v = loginGoLabel(stage, en);
  t('en login stage ' + JSON.stringify(stage), v === 'Sign in', v);
}
// ٣) خطوات استرجاع كلمة المرور: زرار متابعة، ومش «Sign in»
for (const stage of ['fg-req', 'fg-code', 'fg-new', 'fg-email', 'addmail', 'addmail-otp']) {
  const v = loginGoLabel(stage, en);
  t('en continue stage ' + JSON.stringify(stage), v === 'Next', v);
  t('ar continue stage ' + JSON.stringify(stage), loginGoLabel(stage, ar) === 'التالي', loginGoLabel(stage, ar));
}
// ٤) الدليل على العيب القديم: الكتالوج بيدي «متابعة» ⇒ Follow-up، فالزرار كان بيقول follow-up
t('catalog proves the old label', en('متابعة') === 'Follow-up', en('متابعة'));
// ٥) الزرار ما بياخدش نص فاضي في أي حالة
for (const stage of ['', 'otp', 'fg-req', 'addmail']) {
  t('never empty ' + JSON.stringify(stage), String(loginGoLabel(stage, en)).length > 0, loginGoLabel(stage, en));
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
