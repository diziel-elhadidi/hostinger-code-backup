'use strict';
// INFRA-ENFORCE-CONFLICT (2026-12-22): اعتماد العربية كان بيتقفل لأن المطلوب «ترخيص» والمرفوع «رخصة عربية».
// التيست بيثبت إن المقارنة بتوحّد الأسماء، وإن approve.js بيمر منها مش من قائمة محلية.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let N = {};
try { N = require(path.join(root, 'docs-names')); } catch (e) { console.log('load docs-names: ' + e.message); N = {}; }

ok(typeof N.missingDocs === 'function', 'docs-names بيصدّر missingDocs');
ok(typeof N.canonKind === 'function', 'docs-names بيصدّر canonKind');
if (typeof N.missingDocs === 'function') {
  ok(eq(N.missingDocs(['ترخيص'], ['رخصة عربية']), []), 'مطلوب «ترخيص» + مرفوع «رخصة عربية» → مفيش ناقص');
  ok(eq(N.missingDocs(['ترخيص'], ['رخصة العربية']), []), 'مرادف «رخصة العربية» كذلك');
  ok(eq(N.missingDocs(['رخصة عربية'], ['ترخيص']), []), 'بالعكس كذلك (المرفوع باسم «ترخيص»)');
  ok(eq(N.missingDocs(['رخصة عربية', 'التأمين'], ['رخصة عربية']), ['التأمين']), 'الناقص الحقيقي بس هو اللي بيتقال');
  ok(eq(N.missingDocs(['رخصة عربية'], []), ['رخصة عربية']), 'من غير مرفق خالص → ناقص');
  ok(eq(N.missingDocs(['رخصة عربية', 'رخصة عربية'], []), ['رخصة عربية']), 'المطلوب المتكرر بيتحسب مرة');
}
if (typeof N.requiredFrom === 'function') {
  ok(eq(N.requiredFrom({}, 'قلاب'), ['رخصة عربية']), 'الافتراضي = رخصة عربية (مش «ترخيص»)');
  ok(eq(N.requiredFrom({ 'قلاب': ['ترخيص', 'التأمين'] }, 'قلاب'), ['رخصة عربية', 'التأمين']), 'إعداد قديم باسم «ترخيص» بيتوحّد');
}

const src = fs.readFileSync(path.join(root, 'approve.js'), 'utf8');
ok(/DG\.missingDocs\(/.test(src), 'approve.js بيقارن بـmissingDocs');
ok(!/\|\| \['ترخيص'\]/.test(src), 'approve.js مش بيفترض «ترخيص» بالاسم القديم');
ok(/DG\.requiredFor\(/.test(src), 'approve.js بياخد المطلوب من docsgate.requiredFor');

const dg = fs.readFileSync(path.join(root, 'docsgate.js'), 'utf8');
ok(/require\('\.\/docs-names'\)/.test(dg), 'docsgate بيستعمل docs-names (مصدر واحد للأسماء)');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
