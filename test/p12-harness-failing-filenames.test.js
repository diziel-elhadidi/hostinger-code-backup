'use strict';
// p12-harness-failing-filenames.test.js — بند الشيت HARNESS-DOESNT-PRINT-FAILING-FILENAMES (P12)
// البند: الهارنس بيقول failed_files=61 ومابيقولش مين — ٢٨ ملف فاشل مابيطبعوش أي مخرج خالص،
// فأي تقرير فشل مبني على اللوج = تخمين. التيست بيقيس اللي run-all.js بيعمله فعلًا.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

// ١) كل ملف بينتهي بيتسجل في صف فيه اسمه
ok(/rows\.push\(`\$\{status\.padEnd\(5\)\} \$\{f\.padEnd\(34\)\}/.test(SRC), '١) كل ملف بينتهي ليه صف فيه اسمه وحالته وعلاماته');

// ٢) الصفوف بتتطبع في آخر الران
ok(/console\.log\('\\n' \+ rows\.join\('\\n'\)\)/.test(SRC), '٢) جدول الصفوف بيتطبع في آخر الران (اسم الملف ظاهر)');

// ٣) ومخرج الفشل الفوري بيطبع أسطر الخطأ — لكن من غير اسم الملف
const dump = SRC.match(/if \(status !== 'OK'\) console\.log\(([^;]*)\);/);
ok(!!dump, '٣) فيه مخرج فوري للفشل');
ok(dump && /'\[' \+ f \+ '\]'|\bf\b/.test(dump[1]), '٤) مخرج الفشل الفوري بيقول اسم الملف — دلوقتي بيطبع أسطر الخطأ بس، فاللي بيقرا اللوج مش عارف الفشل لمين', dump && dump[1].slice(0, 120));

// ٥) عدّاد الملفات اللي خرجت صفر من غير علامات (FAIL no-verdict) متسجل باسمه
ok(/sumFailExit0\.push\(\{ f,/.test(SRC), '٥) الملفات اللي خرجت ٠ من غير دليل بتتسجل باسمها (مش عدّاد بس)');

console.log('\np12-harness-failing-filenames: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
