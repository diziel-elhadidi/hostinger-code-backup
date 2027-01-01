'use strict';
// test/paysched-defaults-trap.test.js — الفخ: فورم الإعدادات بيحفظ افتراضياته فيقلب النظام.
// القاعدة: أي حفظ من الفورم لازم يطلع ١٠/٥٠/٤٠ — قرار محمد ٢١ ديسمبر. صفر فحوص = فشل صريح.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-paysched-trap');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const src = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
const num = (k) => { const m = src.match(new RegExp(k + '\\s*:\\s*(-?\\d+(?:\\.\\d+)?)')); return m ? Number(m[1]) : null; };
const formDeposit = num('pay_sched_deposit'), formAfter = num('pay_sched_after_load'), formBefore = num('pay_sched_before_unload');

ok('افتراضي الفورم موجود في meta.js', formDeposit !== null && formAfter !== null && formBefore !== null, [formDeposit, formAfter, formBefore]);
ok('افتراضي الفورم = ١٠ / ٥٠ / ٤٠', formDeposit === 10 && formAfter === 50 && formBefore === 40, [formDeposit, formAfter, formBefore]);
ok('افتراضي الفورم مجموعه ١٠٠', formDeposit + formAfter + formBefore === 100, formDeposit + formAfter + formBefore);

const D = require('../db');
const PS = () => { const p = require.resolve('../paysched'); delete require.cache[p]; return require('../paysched'); };

ok('من غير أي إعدادات محفوظة: ١٠/٥٠/٤٠', PS().pcts().join('/') === '10/50/40', PS().pcts());

D.setSetting('pay_sched_deposit', String(formDeposit));
D.setSetting('pay_sched_after_load', String(formAfter));
D.setSetting('pay_sched_before_unload', String(formBefore));
const afterSave = PS().pcts();
ok('بعد «حفظ الفورم» لسه ١٠/٥٠/٤٠ (الفخ مقفول)', afterSave.join('/') === '10/50/40', afterSave);
ok('بعد الحفظ مفيش ٦٠ ولا ٣٠', !afterSave.includes(60) && !afterSave.includes(30), afterSave);

D.setSetting('pay_sched_deposit', '20'); D.setSetting('pay_sched_after_load', '50'); D.setSetting('pay_sched_before_unload', '30');
ok('إعداد صريح ٢٠/٥٠/٣٠ بيتطبق', PS().pcts().join('/') === '20/50/30', PS().pcts());

D.setSetting('pay_sched_deposit', '10'); D.setSetting('pay_sched_after_load', '60'); D.setSetting('pay_sched_before_unload', '30');
ok('حفظ صريح ١٠/٦٠/٣٠ بيتطبق زي ما هو', PS().pcts().join('/') === '10/60/30', PS().pcts());

if (pass + fail === 0) { console.log('FAIL: صفر فحوص'); process.exit(1); }
console.log('paysched-defaults-trap: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
