// UJ-ISTEST-TRUTHY-GATE — بوابة دائمة (أمر main ٢٨ ديسمبر ٣:١٨م):
//   عمود is_test نوعه TEXT وبيخزّن '0.0'، والنص ده truthy في JS. أي `!!x.is_test` أو `x.is_test ?` على صف خام
//   بيوسم فلوس حقيقية كتيست (مراجعة المدير بتتخطاها · فواتير بتختفي). كل قراءة لازم تعدّي على D.isTestVal.
//   ده فحص مصدر (static gate) — مش قياس سلوك: بيفشل لو النمط رجع في ملفات الفلوس.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');
const FILES = ['extras.js', 'server.js', 'invoices.js', 'pricelayer.js', 'tripsplit.js', 'clientprice.js', 'compute.js', 'health.js', 'moneyreview.js'];
const BAD = [/isTest:\s*!!\s*[A-Za-z_$][\w.$]*\.is_test/, /if\s*\(\s*[A-Za-z_$][\w.$]*\.is_test\s*\)/, /[A-Za-z_$][\w.$]*\.is_test\s*\?\s*1\s*:\s*0/];
const hits = [];
for (const f of FILES) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const lines = fs.readFileSync(p, 'utf8').split('\n');
  lines.forEach((ln, i) => {
    if (/^\s*\/\//.test(ln) || /^\s*\*/.test(ln)) return;   // تعليقات مش كود
    if (/isTestVal|_isTestOp|normTestFlag/.test(ln)) return; // القراءة الصح
    for (const re of BAD) if (re.test(ln)) hits.push(f + ':' + (i + 1) + ' :: ' + ln.trim().slice(0, 110));
  });
}
assert.deepStrictEqual(hits, [], 'قراءة is_test بـtruthiness في ملفات الفلوس:\n' + hits.join('\n'));
console.log('UJ-ISTEST-TRUTHY-GATE PASS — صفر نمط truthiness في ' + FILES.length + ' ملف');
