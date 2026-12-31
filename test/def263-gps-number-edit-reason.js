'use strict';
// DEF-263 (GPS-NUMBER-NOT-EDITABLE-BY-OPS) — رقم جهاز التتبع على العربية.
// إيه اللي المكتب بيشوفه غلط لو الشرط مش موجود: مكتب التشغيل بيغيّر رقم جهاز التتبع (اللي بيغذّي
// نسبة التوثيق وبوابة الإسناد) من غير ما حد يعرف مين غيّره ولا ليه ⇒ تتبع العربية يتلخبط
// والإسناد يفتح/يتقفل على رقم غلط.
// القرار المنفّذ على برود (٣٠ ديسمبر): المكتب يقدر يعدّله، بس بسبب مكتوب + سطر تدقيق بالقديم والجديد.
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-263 — تعديل رقم جهاز التتبع');

// ١) المكتب يقدر يعدّل الحقل (مش مقفول على الإدارة)
ok('مكتب التشغيل في قايمة من يقدر يعدّل', /F\('gps_no','رقم جهاز التتبع','text',\{group:'other',edit:\[[^\]]*'operations'/.test(META));

// ٢) التغيير من غير سبب مرفوض
ok('في رفض صريح لتغيير من غير سبب', /تغيير رقم جهاز التتبع محتاج سبب مكتوب/.test(SRV));
ok('السبب لازم ٣ حروف على الأقل', /_gpsReason\.length < 3/.test(SRV));
ok('الرفض بيقرا reason أو gps_reason', /b\.reason \|\| b\.gps_reason/.test(SRV));

// ٣) كل تغيير بيتسجل في التدقيق بالقديم والجديد والسبب
ok('سطر تدقيق باسم الحدث', /D\.audit\(u\.username, 'truck_gps_no', 'trucks', p\[1\]/.test(SRV));
ok('التدقيق فيه from/to/reason', /from: ex\.gps_no \|\| null, to: patch\.gps_no \|\| null, reason:/.test(SRV));

// ٤) البوابة مربوطة بتعديل عربيات فعلًا (مش كود ميت)
ok('الشرط على كيان trucks وعلى حقل gps_no', /if \(e === 'trucks' && 'gps_no' in patch\)/.test(SRV));
ok('الحقل بيغذّي التوثيق (docscore)', /field: 'gps_no'/.test(fs.readFileSync(path.join(ROOT, 'docscore.js'), 'utf8')));

// ٥) مفيش مسار تاني بيعدّل gps_no من غير البوابة
const otherWrites = (SRV.match(/UPDATE trucks SET[^'"`]*gps_no/g) || []).length;
ok('مفيش UPDATE مباشر على gps_no في server.js', otherWrites === 0, otherWrites);

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
