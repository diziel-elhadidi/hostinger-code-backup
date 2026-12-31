'use strict';
// ============================================================================
// LEGAL-SINGLE-SOURCE — الصفحات القانونية من مكان واحد بس.
//   محمد ٣١ ديسمبر ٢٠٢٦: النسخ القديمة المكررة «عملت لخبطة وموقفة حالنا»، وصفحة الشروط
//   كانت بتتخدم من نسخة ميتة في مجلد تاني.
//   التيست ده بيفشل قبل الإصلاح (لأن server.js كان بيرجع لـpublic/ لو القالب مش موجود)
//   وبيفحص إن كل صفحة قانونية ليها ملف واحد تحت templates/legal، ومفيش رجوع لـpublic.
//   node test/legal-single-source.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l) => { if (!c) { fail++; console.log('✗ ' + l); } else { pass++; console.log('✓ ' + l); } };

const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(!/path\.join\(__dirname, 'public', _lg\[0\]\)/.test(server), 'مفيش رجوع لـpublic/ في صفحات الخصوصية والشروط');
ok(!/fs\.existsSync\(_a\) \? _a : path\.join\(__dirname, 'public', _n\)/.test(server), 'مفيش رجوع لـpublic/ في صفحة حذف الحساب');
ok(/LEGAL-SINGLE-SOURCE/.test(server), 'التعليق المرجعي موجود (يتشال مع الإصلاح)');

const must = [
  'templates/legal/terms.html',
  'templates/legal/privacy.html',
  'templates/legal/account-deletion.html',
  'templates/legal/en/privacy.html',
  'templates/legal/account-deletion-en.html',
];
for (const f of must) ok(fs.existsSync(path.join(ROOT, f)), 'الملف موجود: ' + f);

// مفيش نسخة قانونية تانية برّه templates/legal
const dupes = ['public/terms.html', 'public/privacy.html', 'public/en/privacy.html', 'public/account-deletion.html', 'public/account-deletion-en.html'];
for (const f of dupes) ok(!fs.existsSync(path.join(ROOT, f)), 'مفيش نسخة مكررة: ' + f);

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
