'use strict';
// ============================================================================
// test/prayer-js-build-stamp.test.js — أمر-١٩٣/٣ (محمد، ٢٣ ديسمبر ٢٠٢٦)
//
// المشكلة: /prayer.js كان بيتحمّل بـ?pv=4 ثابت، فالكاش بيخدم نسخة قديمة لحد أسبوع
// بعد أي تغيير في محتواه. الحل المعتمد: هيدر no-cache/must-revalidate لـ/prayer.js
// (نفس علاج twofa.js) — كل تحميل بيتأكد من الملف، وETag بيرجّع 304 لو مفيش تغيير.
// ملاحظة: مانستعملش ?v=<hash> هنا لأن صفحة room.html بتتخدم من private/ خام (مفيش
// stampV عليها)، و?pv= ثابت لو اتغيّر لـ?v= هيدخل فرع immutable سنة كاملة — أسوأ.
//   node test/prayer-js-build-stamp.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

// ١) قاعدة no-cache موجودة ومربوطة بـ/prayer.js
ok(/hdrs\['Cache-Control'\] = 'no-cache, must-revalidate, max-age=0'/.test(SRC), 'قاعدة no-cache موجودة في سيرفر الملفات');
const m = SRC.match(/if \(\/\^\\\/prayer\\\.js\$\/i\.test\(pth\)\)[^\n]*no-cache[^\n]*/);
ok(!!m, 'القاعدة متعلقة بـ/prayer.js تحديدًا', m ? m[0].slice(0, 120) : null);

// ٢) بتتطبّق بعد حساب longLived (فبتكسب على أي كاش طويل)
const iLong = SRC.indexOf('const longLived = appVFile');
const iPr = SRC.indexOf("test(pth)) hdrs['Cache-Control']");
ok(iLong > 0 && iPr > iLong, 'القاعدة بعد longLived (بتلغي الكاش الطويل)', { iLong, iPr });

// ٣) مرجع الملف في الصفحات لسه ?pv= (مش ?v= ثابت — ده هيدخل فرع immutable)
// SEC-PRIV-PAGES-403 (١ يناير ٢٠٢٧): room.html بقت في private/ بس — نسخة public/ اتشالت
const pages = ['private/room.html'];
for (const p of pages) {
  const h = fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  ok(/\/prayer\.js\?pv=/.test(h), p + ': المرجع لسه ?pv= (مش ?v= ثابت)');
  ok(!/\/prayer\.js\?v=[0-9a-f]/.test(h), p + ': مفيش ?v=<ثابت> يفتح immutable');
}


// ٤) (2026-12-23) الصفحة الرئيسية بتاخد بصمة بناء حقيقية: ?v= بيتكتبه stampV من assetV()
//    (قيمة متغيّرة كل نشر) — مش ?pv= ثابت زي room.html اللي بتتخدم خام.
const idx = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
ok(/\/prayer\.js\?v=/.test(idx), 'index.html: المرجع ?v= (بيتبصم بـstampV)');
ok(!/\/prayer\.js\?pv=/.test(idx), 'index.html: مفيش ?pv= ثابت');
ok(/const stampV = \(html\) => \{ const v = assetV\(\)/.test(SRC), 'stampV بياخد البصمة الحية من assetV()');
ok(/f === '\/twofa\.html'[\s\S]{0,300}stampV/.test(SRC), 'twofa.html بيتخدم بالبصمة (stampV) مش هاش ثابت');

console.log('\nPRAYER-JS-CACHE: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
