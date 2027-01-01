'use strict';
// test/wizard-next-and-lang.test.js — WIZ-NEXT-DISABLED + WIZ-HIDE-LANG (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) شرط تعطيل «التالي» ما يعتمدش على insOk() في خطوات ٣/٤
ok(!/if \(sb && \(step === 3 \|\| step === 4\)\) sb\.disabled = !insOk\(\)/.test(SRC), 'مفيش تعطيل لـ«التالي» في خطوتي ٣/٤ بشرط insOk');
ok(/if \(sb\) sb\.disabled = \(step === 5\) \? !insOk\(\) : false;/.test(SRC), 'التعطيل على خطوة السداد بس، وغير كده الزرار مفتوح');

// ٢) سلوك الدالة: نحاكيها بالحالة اللي كانت بتقفل الزرار
const at = SRC.indexOf('const syncIns = () =>');
const end = SRC.indexOf('\n', at);
let sim = null;
if (at > 0) {
  const line = SRC.slice(at, end);
  sim = (step, insOkVal) => {
    const sb = { disabled: false };
    const modalEl = { querySelector: () => sb };
    const syncPay = () => {};
    const cvFld = { style: {} };
    const w = { ins_type: { value: 'مؤمن' } };
    const fn = new Function('syncPay', 'cvFld', 'w', 'modalEl', 'step', 'insOk', line + '\nreturn syncIns;')(syncPay, cvFld, w, modalEl, step, () => insOkVal);
    fn();
    return sb.disabled;
  };
}
if (sim) {
  ok(sim(3, false) === false, 'خطوة ٣: «التالي» مفتوح حتى لو التأمين ناقص', sim(3, false));
  ok(sim(4, false) === false, 'خطوة ٤: «التالي» مفتوح حتى لو التأمين ناقص', sim(4, false));
  ok(sim(5, false) === true, 'خطوة ٥: لسه بيقفل لو التأمين ناقص', sim(5, false));
  ok(sim(5, true) === false, 'خطوة ٥: بيفتح لما التأمين تمام', sim(5, true));
}

// ٣) زر اللغة: بيتخفي في الويزارد ويرجع في closeModal
ok(/const _lb = document\.getElementById\('dz-lang-btn'\); if \(_lb\) \{ try \{ _lb\.dataset\.dzPrev/.test(SRC), 'الويزارد بيخفي زر اللغة');
ok(/function closeModal\(\) \{ \{ const _lb = document\.getElementById\('dz-lang-btn'\)/.test(SRC), 'closeModal بيرجّع زر اللغة');
ok(/'dz-lang-btn'/.test(SRC) && /seg\('lg', \[\['ar', 'ع', 'العربية'\], \['en', 'EN', 'English'\]\]/.test(SRC), 'مفتاح اللغة في الإعدادات لسه موجود');

console.log('\nwizard-next-and-lang: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
