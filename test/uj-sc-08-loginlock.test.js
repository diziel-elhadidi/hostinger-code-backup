'use strict';
// test/uj-sc-08-loginlock.test.js — بند UJ-SC-08
// قفل الزوج (حساب + IP): بعد عدد محاولات فاشلة معرّف، الزوج يتقفل لمدة محددة، وIP تاني مايتقفلش،
// والتصفير بيرجّعه.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-sc08-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }),
  } };
} catch (e) {}
let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
let L = null;
try { L = require('../loginlock'); } catch (e) { console.log('✗ loginlock.js مش موجود: ' + e.message); process.exit(1); }
ok(typeof L.lockedFor === 'function' && typeof L.noteFail === 'function', 'وحدات قفل الزوج موجودة (lockedFor/noteFail)', [typeof L.lockedFor, typeof L.noteFail]);
ok(Number(L.MAX_FAILS) > 0 && Number(L.LOCK_MS) > 0, 'سياسة القفل معلنة (حد المحاولات ومدة القفل)', [L.MAX_FAILS, L.LOCK_MS]);
const D = require('../db');
L.ensure(D);
const IP = '10.9.9.9', U = 'sc08_user';
ok(L.lockedFor(D, IP, U) === 0, 'قبل أي محاولة: مفيش قفل', L.lockedFor(D, IP, U));
for (let i = 0; i < Number(L.MAX_FAILS); i++) L.noteFail(D, IP, U);
const left = L.lockedFor(D, IP, U);
ok(left > 0, 'بعد الحد: الزوج (حساب+IP) اتقفل', left);
ok(left > 3600, 'مدة القفل بالساعات (أكبر من ساعة)', left);
ok(L.lockedFor(D, '10.8.8.8', U) === 0, 'IP تاني بنفس الحساب مش متقفل', L.lockedFor(D, '10.8.8.8', U));
L.reset(D, IP, U);
ok(L.lockedFor(D, IP, U) === 0, 'التصفير بيرفع القفل', L.lockedFor(D, IP, U));
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK sc08'));
process.exit(fails ? 1 : 0);
