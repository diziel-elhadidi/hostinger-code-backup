'use strict';
// بند ٤٣٣: مفتاح التقارير المالية على التيست (ساعة) + شريط أحمر.
// ملاحظة مفتوحة: قرار محمد بيقول «الضرائب وتصدير المحاسب مستبعدين دائمًا» — والكود الحالي بيحط الضرائب تحت المفتاح زي القوائم.
// الاختبار بيثبت الحالة الحالية، والسؤال مرفوع لـmain.
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const code = (s) => String(s).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const fkC = code(rd('fintestkey.js'));
ok('key has an expiry', /expires_at/.test(fkC) && /remaining_seconds/.test(fkC));
ok('key auto-deactivates when expired', /active=0/.test(fkC));
ok('activation and deactivation are audited', /fin_test_key_activate/.test(fkC) && /fin_test_key_deactivate/.test(fkC));
ok('key only exists on the test environment', /const ON = \(\) =>/.test(fkC) && /isTestEnv\(\)/.test(fkC));
ok('admin-only activation', /u\.role !== 'admin'/.test(fkC));

const stC = code(rd('statements.js'));
ok('financial statements call the key gate', /requireActive\(forbid\)/.test(stC));
ok('gate runs before any statement route', stC.indexOf('requireActive(forbid)') > 0 && stC.indexOf('requireActive(forbid)') < stC.indexOf("p[1] === 'trial-balance'"));

const taxC = code(rd('tax.js'));
ok('tax screen is gated too (current behaviour, question open)', /requireActive\(forbid\)/.test(taxC));

const appC = code(rd('public/app.js'));
ok('red banner exists', /finKeyBanner/.test(appC) && /#b3261e/.test(appC));
ok('banner shows the remaining minutes', /remaining_seconds/.test(appC));
ok('settings screen toggles the key', /fin-test-key/.test(appC));

console.log('\n433: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
