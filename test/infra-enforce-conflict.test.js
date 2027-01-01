'use strict';
// test/infra-enforce-conflict.test.js — 2026-12-22 · INFRA-ENFORCE-CONFLICT
//
// العيب: approve.js كان بيدور على مستند نوعه «ترخيص» (الافتراضي)، بينما uploads.js بيطبّع
// «ترخيص» → «رخصة عربية» عند الرفع. يعني الشرط ما كانش يتحققش أبدًا: العربية المرفوعة
// برخصتها كانت بتتحسب ناقصة، أو (الأخطر) الشيك يعدّي على مرفق نوعه غلط.
// الإصلاح: المقارنة بقت بنفس تطبيع الرفع (uploads.missingDocs / canonKind).
//
// بيفشل على الكود القديم (مفيش missingDocs، وapprove.js مش بيطبّع) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

const UP = require(path.join(ROOT, 'attachkinds'));

// ---- ١) التطبيع نفسه ----
ok(typeof UP.canonKind === 'function', 'attachkinds.canonKind موجود (مصدر واحد)');
ok(UP.canonKind('ترخيص', null) === 'رخصة عربية', '«ترخيص» بتتطبّع لـ«رخصة عربية»');
ok(UP.canonKind('رخصة العربية', null) === 'رخصة عربية', '«رخصة العربية» بتتطبّع لنفس القيمة');

// ---- ٢) المقارنة بين المطلوب والمرفوع ----
ok(typeof UP.missingDocs === 'function', 'attachkinds.missingDocs موجود (مقارنة موحّدة)');
if (typeof UP.missingDocs === 'function') {
  ok(UP.missingDocs(['ترخيص'], ['رخصة عربية']).length === 0, 'المطلوب «ترخيص» والمرفوع «رخصة عربية» = مفيش ناقص');
  ok(UP.missingDocs(['رخصة عربية'], ['ترخيص']).length === 0, 'بالعكس كمان = مفيش ناقص (بيانات قديمة)');
  ok(JSON.stringify(UP.missingDocs(['ترخيص'], [])) === JSON.stringify(['رخصة عربية']), 'مفيش مرفوع = الناقص بالقيمة الموحّدة', JSON.stringify(UP.missingDocs(['ترخيص'], [])));
  ok(UP.missingDocs(['ترخيص', 'رخصة عربية'], ['رخصة عربية']).length === 0, 'التكرار في المطلوب ما بيعملش ناقص وهمي');
  ok(JSON.stringify(UP.missingDocs(['رخصة عربية', 'تأمين'], ['رخصة عربية'])) === JSON.stringify(['تأمين']), 'الناقص الحقيقي بس هو اللي بيطلع');
}

// ---- ٣) اعتماد الشاحنة بقى بيستخدم نفس التطبيع ----
const ap = read('approve.js');
ok(ap.length > 0, 'approve.js مقروء');
ok(/require\('\.\/attachkinds'\)/.test(ap), 'approve.js بياخد attachkinds');
ok(/canonKind\(k, null\)/.test(ap), 'approve.js بيطبّع المستندات المطلوبة');
ok(/canonKind\(x\.kind, null\)/.test(ap), 'approve.js بيطبّع المرفوع (بما فيه الصفوف القديمة)');
ok(/missingDocs\(/.test(ap), 'approve.js بيقارن بـmissingDocs');
ok(!/const need = map\[r\.type\] \|\| map\['\*'\] \|\| \['ترخيص'\];\n\s*const have = new Set\(D\.db\.prepare\("SELECT DISTINCT kind FROM attachments WHERE entity='trucks' AND ref_code=\?"\)\.all\(r\.code\)\.map\(x => x\.kind\)\)/.test(ap), 'المقارنة القديمة الخام اتشالت');

// ---- ٤) الرفع لسه بيطبّع زي الأول (مفيش تراجع) ----
ok(/'ترخيص': 'رخصة عربية'/.test(read('attachkinds.js')), 'جدول المرادفات في attachkinds.js زي ما هو');
ok(/require\('\.\/attachkinds'\)/.test(read('uploads.js')), 'الرفع (uploads.js) بياخد نفس المصدر');

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
