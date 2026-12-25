'use strict';
// test/ui-272.test.js — بند UI-272: كارت/بند «مفتاح التقارير المالية (بيئة التيست)» ظاهر على برود والسيرفر بيرفض.
// مفيش فشل-أول — التيست بيثبت الحماية الحالية: الكارت مربوط بعلم البيئة اللي السيرفر بيبعته،
// والعلم نفسه = fintestkey.ON() = D.isTestEnv()، يعني على برود الكارت مش بيظهر والبوابة مش شغالة أصلاً.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const FTK = fs.readFileSync(path.join(__dirname, '..', 'fintestkey.js'), 'utf8');
ok(/if \(isAdmin && S\.meta\.is_test_env\) main\.appendChild\(finTestKeyPanel\(\)\);/.test(APP), 'UI-272: الكارت مشروط بـisAdmin + is_test_env');
ok(/is_test_env: \(\(\) => \{ try \{ return !!require\('\.\/fintestkey'\)\.ON\(\); \}/.test(SRV), 'UI-272: السيرفر بيبعت العلم من fintestkey.ON()');
ok(/const ON = \(\) => \{ try \{ return !!D\.isTestEnv\(\); \}/.test(FTK), 'UI-272: ON() = D.isTestEnv() — برود = false');
ok(/if \(!ON\(\)\) \{ const e = new Error\('هذا المفتاح لبيئة الاختبار فقط'\)/.test(FTK), 'UI-272: التفعيل بيرفض بره بيئة التيست');
const defs = (APP.match(/function finTestKeyPanel\(\)/g) || []).length;
const calls = (APP.match(/finTestKeyPanel\(\)/g) || []).length;
ok(defs === 1 && calls === 2, 'UI-272: تعريف واحد + نداء واحد محمي بس', 'defs=' + defs + ' calls=' + calls);
console.log((fail ? 'FAIL' : 'OK') + ' ui-272 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
