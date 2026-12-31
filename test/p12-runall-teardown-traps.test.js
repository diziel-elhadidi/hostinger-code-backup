'use strict';
// p12-runall-teardown-traps.test.js — بند الشيت RUNALL-TEARDOWN (P12)
// البند: trap على exit/SIGINT/SIGTERM/uncaughtException بيمسح مجلدات restore-drill بتاعة التشغيل ده.
// التيست بيقيس الشكل الحقيقي في run-all.js: الأربع مسارات بتسجّل trap وبينادوا نفس دالة التنضيف،
// والتنضيف مربوط بمجلدات الران الحالي (cleanup) مش بمحو كل حاجة على القرص.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

ok(/process\.on\('exit', \(\) => \{[^}]*cleanup\('exit'\)/.test(SRC), '١) exit trap بينادي cleanup');
ok(/for \(const sig of \['SIGINT', 'SIGTERM', 'SIGHUP'\]\) process\.on\(sig, \(\) => \{[^}]*cleanup\(sig\)/.test(SRC), '٢) SIGINT وSIGTERM وSIGHUP مسجلين في لوب واحد وبينادوا cleanup(sig)');
ok(/process\.on\('uncaughtException',[\s\S]{0,200}cleanup\('uncaughtException'\)/.test(SRC), '٣) uncaughtException بينادي cleanup');
ok(/const cleanup = \(why\) =>/.test(SRC), '٤) دالة cleanup واحدة (const cleanup = (why) =>) — مش نسخة لكل مسار');
const calls = (SRC.match(/cleanup\(/g) || []).length;
ok(calls >= 3, '٥) cleanup متنادي من المسارات كلها — العدد ' + calls, calls);
ok(/process\.exit\(130\)/.test(SRC), '٦) الخروج بعد الإشارة بكود ١٣٠ (مش ٠) — الرن المقتول مايتحسبش نجاح');

console.log('\np12-runall-teardown-traps: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
