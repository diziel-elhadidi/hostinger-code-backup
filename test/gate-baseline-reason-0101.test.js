'use strict';
// test/gate-baseline-reason-0101.test.js — ١ يناير ٢٠٢٧ (قرار main):
//   الفشل المسموح في بيزلاين برود لازم يكون **باسم وسبب**: <ملف>|<كود سبب>|<دليل>.
//   سطر بلا سبب = رفض البوابة (BASELINE_NO_REASON) — قبل التعديل كان السطر العريان بيعدّي.
//   و test/known-fails.txt بيتولّد من نفس البيزلاين بأمر، مش بيتكتب بإيد.
const assert = require('node:assert');
const G = require('../scripts/gate-baseline');

const SHA = '756346e5';
const LOG = [
  'OK    a-pass.test.js ✓3 ✗0',
  'FAIL  b-fail.test.js ✓1 ✗2',
  'FAIL  c-fail.test.js ✓0 ✗4',
].join('\n');

function run(baselineText, logText, expectSha) {
  return G.decide({ baselineText, logText: logText == null ? LOG : logText, expectSha: expectSha === undefined ? SHA : expectSha });
}

// ١) السطر العريان (الصيغة القديمة) = رفض بسبب مكتوب
{
  const r = run('# baseline_sha=' + SHA + '\nb-fail.test.js\nc-fail.test.js');
  assert.strictEqual(r.ok, false, 'السطر العريان لازم يرفض');
  assert.strictEqual(r.reason, 'baseline_no_reason', 'السبب لازم يكون baseline_no_reason — الفعلي ' + r.reason);
  assert.strictEqual(r.baseline_no_reason, 2, 'السطرين بلا سبب — الفعلي ' + r.baseline_no_reason);
}

// ٢) الصيغة بالسبب + الفشل نزل = عدّي (الفشل معروف باسمه وسببه)
{
  const LOG2 = ['OK    a-pass.test.js ✓3 ✗0', 'FAIL  b-fail.test.js ✓1 ✗2'].join('\n');
  const r = run('# baseline_sha=' + SHA + '\n' +
    'b-fail.test.js|OLD-DEBT-1|كوميت 6da616bb — التيست بيفترض موديل قديم\n' +
    'a-pass.test.js|OLD-DEBT-2|كان فاشل على برود وبقى أخضر', LOG2);
  assert.strictEqual(r.ok, true, 'بيزلاين بأسباب وفشل نازل لازم يعدّي — السبب: ' + r.reason + ' ' + r.detail);
  assert.strictEqual(r.baseline_files, 2, 'ملفين في البيزلاين');
  assert.strictEqual(r.candidate_failed, 1, 'فاشل واحد في الران — الفعلي ' + r.candidate_failed);
}

// ٣) سطر فيه ملف وسبب من غير دليل = رفض (الدليل مش اختياري)
{
  const r = run('# baseline_sha=' + SHA + '\nb-fail.test.js|OLD-DEBT-1|\nc-fail.test.js|OLD-DEBT-2|دليل');
  assert.strictEqual(r.ok, false, 'سطر بلا دليل لازم يرفض');
  assert.strictEqual(r.reason, 'baseline_no_reason', 'السبب baseline_no_reason — الفعلي ' + r.reason);
}

// ٤) فشل جديد مش في البيزلاين = رفض (الاتجاه التاني — لازم يفضل شغال)
{
  const r = run('# baseline_sha=' + SHA + '\nb-fail.test.js|OLD-DEBT-1|دليل');
  assert.strictEqual(r.ok, false, 'فشل جديد لازم يرفض');
  assert.strictEqual(r.reason, 'new_failures', 'السبب new_failures — الفعلي ' + r.reason);
  assert.deepStrictEqual(r.new_failures, ['c-fail.test.js'], 'الفشل الجديد = c-fail.test.js');
}

// ٥) بيزلاين لـsha تاني = رفض (الفشل مايتوارثش مع نشرة جديدة)
{
  const r = run('# baseline_sha=aaaaaaaa\nb-fail.test.js|OLD-DEBT-1|دليل\nc-fail.test.js|OLD-DEBT-2|دليل');
  assert.strictEqual(r.ok, false, 'sha مختلف لازم يرفض');
  assert.strictEqual(r.reason, 'baseline_sha_mismatch', 'السبب baseline_sha_mismatch — الفعلي ' + r.reason);
}

// ٦) التوليد: known-fails من نفس البيزلاين، وكل سطر فيه سبب
{
  const g = G.emitKnownFails({
    baselineText: '# baseline_sha=' + SHA + '\n' +
      'b-fail.test.js|OLD-DEBT-1|دليل واحد\n' +
      'c-fail.test.js|OLD-DEBT-2|دليل اتنين\n',
    logText: LOG,
  });
  assert.ok(g.text.includes('# baseline_sha=' + SHA), 'الملف المولّد بيحمل الـsha');
  assert.ok(/b-fail\.test\.js\|OLD-DEBT-1\|دليل واحد/.test(g.text), 'سطر b-fail بسبب');
  assert.ok(/c-fail\.test\.js\|OLD-DEBT-2\|دليل اتنين/.test(g.text), 'سطر c-fail بسبب');
  assert.strictEqual(g.count, 2, 'عدد الأسطر ٢ — الفعلي ' + g.count);
}

// ٧) التوليد من بيزلاين بلا أسباب = رفض، ومفيش ملف بيتكتب ناقص
{
  const g = G.emitKnownFails({ baselineText: '# baseline_sha=' + SHA + '\nb-fail.test.js\n', logText: LOG });
  assert.strictEqual(g.no_reason.length, 1, 'سطر واحد بلا سبب — الفعلي ' + g.no_reason.length);
}

// ٨) ملف بقى أخضر بيتعلّم في المولّد (عشان يتشال من البيزلاين)
{
  const g = G.emitKnownFails({
    baselineText: '# baseline_sha=' + SHA + '\na-pass.test.js|OLD-DEBT-3|كان فاشل وبقى أخضر\n',
    logText: LOG,
  });
  assert.ok(/بقى أخضر/.test(g.text), 'المولّد بيقول إن a-pass بقى أخضر');
}

console.log('GATE-BASELINE-REASON-0101 PASS — ٨ فحوص');
