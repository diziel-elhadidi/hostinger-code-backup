'use strict';
// L10N-TEXT-COMPARE-APPJS — المطابقة على القيمة الخام مش على النص المعروض.
//   العيب (public/app.js): `el.querySelector('.cmt-b').textContent === a.note` — التذكير كان
//   بيتطابق مع سطر التواصل بنص **العرض**. أي تزيين/مسافات/تغيير لغة بيكسر المطابقة، فالتذكير
//   بيظهر كسطر تاني مكرر في سجل التواصل — ومحمد بيرجع للسجل ده في الخلافات.
//   الإصلاح: الصف بيحمل القيمة الخام (summary) ومعرّف التواصل، والمقارنة بتتم على القيمة
//   بعد تطبيع المسافات (normNote). مفيش تغيير في شكل البيانات المخزنة — الصفوف القديمة زي ما هي.
//   node test/l10n-text-compare-appjs.test.js
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const raw = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// الكود الحيّ بس — تعليقات السطر الكامل مستبعدة (وصف الإصلاح نفسه بيمسّي النمط القديم)
const src = raw.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');

// ١) المقارنة بالنص المعروض اتشالت
ok('مفيش مقارنة على textContent مع ملاحظة النشاط', !/textContent\s*===\s*a\.note/.test(src) && !/\.cmt-b'\)\s*\|\|\s*\{\}\)\.textContent\s*===/.test(src));

// ٢) الصف بيحمل القيمة الخام والمعرّف
ok('صف التواصل بيحمل summary الخام', /items\.push\(\{\s*at,\s*summary:\s*x\.summary/.test(src));
ok('صف التواصل بيحمل معرّف التواصل', /items\.push\(\{\s*at,\s*summary:\s*x\.summary,\s*intId:\s*x\.id/.test(src));

// ٣) المطابقة على القيمة الخام بعد التطبيع
ok('المطابقة على normNote(summary) ضد normNote(note)', /normNote\(i\.summary\)\s*===\s*normNote\(a\.note\)/.test(src));
ok('المطابقة بتشترط معرّف تواصل موجود', /items\.find\(i => i\.intId &&/.test(src));

// ٤) العلامة بتتسجّل بمعرّف النشاط (مش 1)
ok('العلامة = معرّف النشاط', /twin\.el\._act = a\.id;/.test(src));

// ٥) الدالة normNote موجودة وبتطبّع فعلًا (تنفيذ حقيقي)
const m = raw.match(/const normNote = \(v\) => [^\n]+/);
ok('normNote معرّفة', !!m, m && m[0]);
let normNote = null;
if (m) { try { normNote = eval('(' + m[0].replace('const normNote = ', '').replace(/;$/, '') + ')'); } catch (e) { normNote = null; } }
ok('normNote بتنفّذ', typeof normNote === 'function');
if (typeof normNote === 'function') {
  ok('مسافات زيادة مش بتفرق', normNote('اتكلمنا   مع العميل ') === 'اتكلمنا مع العميل', JSON.stringify(normNote('اتكلمنا   مع العميل ')));
  ok('سطر جديد مش بيفرق', normNote('اتكلمنا\nمع العميل') === 'اتكلمنا مع العميل', JSON.stringify(normNote('اتكلمنا\nمع العميل')));
  ok('نص مختلف بيفضل مختلف', normNote('اتكلمنا مع العميل') !== normNote('اتكلمنا مع المورد'));
  ok('null/undefined = فاضي', normNote(null) === '' && normNote(undefined) === '');
}
// ٦) الحالة اللي كانت بتكسر: نفس الملاحظة معروضة بمسافات مختلفة ⇒ نفس المفتاح ⇒ مفيش سطر مكرر
if (typeof normNote === 'function') {
  const stored = 'اتكلمنا مع العميل عن السعر';
  const displayed = '  اتكلمنا   مع العميل عن السعر\n';
  ok('النص المعروض اتزيّن ⇒ لسه نفس المفتاح (مفيش تكرار)', normNote(displayed) === normNote(stored), JSON.stringify([normNote(displayed), normNote(stored)]));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
