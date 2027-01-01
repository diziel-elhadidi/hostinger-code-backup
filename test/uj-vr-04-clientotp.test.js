'use strict';
// test/uj-vr-04-clientotp.test.js — بند UJ-VR-04 «توثيق الموبايل/الإيميل بكود»
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-vr04-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }),
  } };
} catch (e) { }

let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
let C = null;
try { C = require('../clientotp'); } catch (e) { console.log('✗ clientotp.js مش موجود/مش بيتحمّل: ' + e.message); process.exit(1); }
ok(typeof C.request === 'function', 'طلب كود (request) موجود', typeof C.request);
ok(typeof C.verify === 'function', 'تحقق من الكود (verify) موجود', typeof C.verify);
ok(typeof C.eligible === 'function', 'أهلية الحساب (eligible) موجودة', typeof C.eligible);
ok(typeof C.validEmail === 'function', 'التحقق من صيغة الإيميل موجود', typeof C.validEmail);
ok(C.validEmail('a@b.co') === true, 'إيميل سليم بيعدي', C.validEmail('a@b.co'));
ok(C.validEmail('not-an-email') === false, 'إيميل غلط بيترفض', C.validEmail('not-an-email'));
ok(Number(C.TTL) > 0, 'صلاحية الكود محددة (TTL > 0)', C.TTL);
ok(Number(C.TRY_MAX) > 0 && Number(C.SEND_MAX) > 0, 'حدود المحاولات والإرسال معرّفة', [C.TRY_MAX, C.SEND_MAX]);
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK vr04'));
process.exit(fails ? 1 : 0);
