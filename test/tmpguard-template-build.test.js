'use strict';
// 2026-01-01: ضابط موجب وسالب لحارس tmpguard بعد استثناء بناء قالب السكيما.
const { tmpRefusedByGuard } = require('../ops/tmpguard');
const PROD = '/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs';
const OTHER = '/home/u203575446/somewhere-else';
let pass = 0, fail = 0;
const t = (n, got, want) => { if (got === want) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + ' — got=' + got + ' want=' + want); } };
t('بناء القالب: كود برود + بيانات /tmp + المتغيّر ⇒ مسموح', tmpRefusedByGuard('/tmp/dz-test-1', PROD, { DZ_SCHEMA_TEMPLATE_BUILD: '1' }), false);
t('ضابط سالب: نفس النداء بدون المتغيّر ⇒ مرفوض', tmpRefusedByGuard('/tmp/dz-test-1', PROD, {}), true);
t('ضابط سالب: المتغيّر بقيمة غير 1 ⇒ مرفوض', tmpRefusedByGuard('/tmp/dz-test-1', PROD, { DZ_SCHEMA_TEMPLATE_BUILD: 'true' }), true);
t('ضابط سالب: بيانات برود من كود مش برود ⇒ مرفوض', tmpRefusedByGuard('/home/u203575446/ops-data', OTHER, {}), true);
t('برود على بياناته ⇒ مسموح', tmpRefusedByGuard('/home/u203575446/domains/dashboard.diziel.app/ops-data', PROD, {}), false);
t('كود مش برود + /tmp ⇒ مسموح', tmpRefusedByGuard('/tmp/dz-test-1', OTHER, {}), false);
console.log('tmpguard-template-build: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
