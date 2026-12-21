'use strict';
// التيست: النص العربي مايتغطّاش بالإنجليزي لما المُرسل واجهته إنجليزي.
const test=require('node:test'); const assert=require('node:assert');
const fs=require('fs'); const src=fs.readFileSync(require('path').join(__dirname,'..','notify.js'),'utf8');
test('مفيش تحويل للنص العربي وقت التخزين', () => {
  assert.strictEqual(/if \(_lang === 'en'\) \{ if \(titleEn\) title = titleEn/.test(src), false);
});
test('العربي والإنجليزي بيتخزنوا في حقولهم', () => {
  assert.ok(/INSERT INTO notifications\(user_id,title,body,title_en,body_en/.test(src));
});
test('لغة الطالب لسه بتتبعت في الـpayload', () => {
  assert.ok(/lang: _lang/.test(src));
});
