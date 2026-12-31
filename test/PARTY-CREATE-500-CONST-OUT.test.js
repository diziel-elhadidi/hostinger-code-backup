'use strict';
// test/PARTY-CREATE-500-CONST-OUT.test.js
// العيب (٣٠/١٢/٢٠٢٦): POST /api/parties و/drivers و/agents بيرجعوا ٥٠٠
//   TypeError: Assignment to constant variable. at server.js:4976
// السبب: `out` جاي من destructuring بـ`const` (server.js:4939) وبعدين بيتعاد إسناده
//   في سطر enforceEntity، فأي إنشاء كيان شخصي بيرمي قبل ما يقرا أي حقل.
// الإصلاح: الإعلان `let` بدل `const` (server.js:4939).
// التشغيل: node test/PARTY-CREATE-500-CONST-OUT.test.js
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const lines = SRC.split('\n');

// ١) الإعلان اللي بيغذّي `out` في مسار الإنشاء لازم يكون let (قابل لإعادة الإسناد)
const declIdx = lines.findIndex((l) => /\{ *out, *full, *after, *creditWarn *\} *= *prepare\(e, b, u, null\)/.test(l));
ok(declIdx >= 0, '١) لقيت إعلان out في مسار الإنشاء', declIdx + 1);
const decl = declIdx >= 0 ? lines[declIdx] : '';
ok(/^\s*let \{/.test(decl), '٢) الإعلان let مش const (server.js:' + (declIdx + 1) + ')', decl.trim().slice(0, 80));

// ٣) سطر enforceEntity موجود — بأي شكل من الشكلين المقبولين:
//    (أ) `out = ...enforceEntity(...)` مع `let` فوقه، أو
//    (ب) `const _enf = ...enforceEntity(...)` ثم دمج الناتج في `out`.
//    ٣١ ديسمبر ٢٠٢٦: الكود على الشجرة بقى الشكل (ب) — والفحص القديم كان بيتأكد من الشكل (أ) بالحرف
//    فبقى يفشل على كود سليم. اللي بيهم إن الناتج بيوصل لـ`out` من غير إعادة إسناد لـconst.
const asgIdx = lines.findIndex((l) => /out = require\('\.\/persons'\)\.enforceEntity|const\s+_enf\s*=\s*require\('\.\/persons'\)\.enforceEntity/.test(l));
ok(asgIdx >= 0, '٣) سطر enforceEntity موجود', asgIdx + 1);
ok(asgIdx > declIdx, '٤) enforceEntity بعد إعلان out في نفس المسار');

// ٥) مفيش إعادة إسناد لـout لو كان معرّف بـconst (ده العيب الأصلي: ٥٠٠ عند الإنشاء)
const between = lines.slice(declIdx, asgIdx + 1).filter((l) => /\b(const|let|var)\s*\{?\s*out\b/.test(l));
const isConst = between.length === 1 && /\bconst\b/.test(between[0]);
const reassign = lines.slice(declIdx, asgIdx + 1).some((l) => /^\s*out\s*=/.test(l));
ok(!(isConst && reassign), '٥) مفيش إعادة إسناد لـout لو معرّف const', 'const=' + isConst + ' reassign=' + reassign);

// ٦) السلوك: enforceEntity بيرجّع كائن صالح للإسناد (مش undefined) للكيانات التلاتة
const persons = require('../persons');
ok(typeof persons.enforceEntity === 'function', '٦) persons.enforceEntity دالة');
for (const e of ['parties', 'drivers', 'agents']) {
  let r = null, threw = null;
  try { r = persons.enforceEntity(e, { code: 'TST-1', name: 'اختبار', type: 'عميل', national_id: '30001161882707' }, { strict: true }); }
  catch (err) { threw = err && err.message; }
  ok(threw === null || /HttpErr|رقم|قومي|مطلوب/.test(String(threw)), '٧) enforceEntity(' + e + ') ما بيرميش TypeError', threw);
  if (r !== null) ok(typeof r === 'object' && r !== null, '٨) enforceEntity(' + e + ') بيرجّع كائن');
}

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
