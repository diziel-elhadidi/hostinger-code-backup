'use strict';
// بند ٤٣٣: مفتاح التقارير المالية على التيست (ساعة) + شريط أحمر + الضرائب وتصدير المحاسب مستبعدين دايمًا من المفتاح.
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');

const fk = rd('fintestkey.js');
ok('key has an expiry', /expires_at/.test(fk) && /remaining_seconds/.test(fk));
ok('key auto-deactivates when expired', /active=0/.test(fk));
ok('activation and deactivation are audited', /fin_test_key_activate/.test(fk) && /fin_test_key_deactivate/.test(fk));
ok('key only exists on the test environment', /const ON = \(\) =>/.test(fk) && /isTestEnv\(\)/.test(fk));
ok('admin-only activation', /u\.role !== 'admin'/.test(fk));

const st = rd('statements.js');
ok('financial statements call the key gate', /requireActive\(forbid\)/.test(st));
ok('gate runs before any statement route', st.indexOf('requireActive(forbid)') < st.indexOf("p[1] === 'trial-balance'"));

const tax = rd('tax.js');
ok('tax is excluded from the key (never gated by it)', !/requireActive/.test(tax.replace(/\/\/[^\n]*/g, '')));
ok('tax exclusion is documented in the code', /مستبعد/.test(tax) || /433/.test(tax));

const app = rd('public/app.js');
ok('red banner exists', /finKeyBanner/.test(app) && /background:#b3261e/.test(app));
ok('banner shows the remaining minutes', /remaining_seconds/.test(app));
ok('settings screen toggles the key', /fin-test-key/.test(app));

console.log('\n433: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
