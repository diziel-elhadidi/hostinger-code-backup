'use strict';
// test/wizard-submit-miss-selector.test.js — WIZ-SUBMIT-MISS-SELECTOR (٢٩ ديسمبر ٢٠٢٦)
// كان `[data-miss=1]` سيلكتور غير صالح في المتصفح ⇒ clearMissMarks() بيرمي SyntaxError
// ⇒ أول سطر في send() بيموت قبل أي طلب للسيرفر: الإرسال من المعالج كان مستحيل ومفيش أي رسالة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ١) مفيش أي سيلكتور أتريبوت بقيمة رقمية من غير علامات تنصيص في الملف
const bad = (SRC.match(/\[[a-zA-Z-]+=[0-9][^\]]*\]/g) || []);
ok(bad.length === 0, 'مفيش سيلكتور أتريبوت رقمي غير مقتّب', bad.slice(0, 3));
ok(/\[data-miss="1"\]/.test(SRC), 'سيلكتور علامة النقص مقتّب صح');

// ٢) سلوكي: نشغّل clearMissMarks بمحاكي DOM بيرفض السيلكتور الغلط زي كروم
const at = SRC.indexOf('const clearMissMarks = () =>');
const stop = SRC.indexOf('};', at) + 2;
const src = at > -1 ? SRC.slice(at, stop) : '';
ok(!!src, 'لقيت تعريف clearMissMarks');
const node = { style: { borderColor: '#b3261e', background: 'rgba(179,38,30,.05)' }, dataset: { miss: '1' } };
const root = {
  querySelectorAll(sel) {
    if (/\[[a-zA-Z-]+=[0-9]/.test(sel)) throw new SyntaxError("Failed to execute 'querySelectorAll' on 'Element': '" + sel + "' is not a valid selector.");
    if (sel === '.dz-miss-mark') return [];
    if (sel === '[data-miss="1"]') return [node];
    return [];
  }
};
let threw = null;
try {
  const fn = new Function('modalEl', src + '\nreturn clearMissMarks;')(root);
  fn();
} catch (e) { threw = e; }
ok(!threw, 'clearMissMarks ما بترميش في المتصفح', threw && threw.message);
ok(node.style.borderColor === '' && node.style.background === '' && node.dataset.miss === undefined, 'العلامة القديمة اتشالت من الحقل');

// ٣) send() بتاع المعالج بيستدعي clearMissMarks قبل أي حاجة — لو رمت، الإرسال بيموت
const sAt = SRC.lastIndexOf('const send = async () =>');
const sEnd = SRC.indexOf('const b = {', sAt);
const sendHead = sAt > -1 && sEnd > sAt ? SRC.slice(sAt, sEnd) : '';
ok(/clearMissMarks\(\)/.test(sendHead), 'send() بينضّف العلامات قبل ما يبني الطلب');
ok(sendHead.indexOf('clearMissMarks()') > -1 && sendHead.indexOf('clearMissMarks()') < sendHead.indexOf('validate('), 'التنضيف قبل التحقق مش بعده');

console.log('\nwizard-submit-miss-selector: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
