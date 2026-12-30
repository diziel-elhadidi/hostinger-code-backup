'use strict';
// test/data-tmp-ci.test.js — حارس قاعدة البيانات: /tmp مسموح، مسار برود مرفوض.
//   node test/data-tmp-ci.test.js
// قرار main 2026-12-22: الحارس اتعمل يمنع التشغيل جوه شجرة برود، مش يمنع /tmp.
const { tmpRefusedByGuard } = require('../ops/tmpguard');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const HOST_CODE = '/home/u203575446/domains/test.diziel.app/nodejs';
const PROD_CODE = '/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs';
const CI_CODE = '/home/runner/work/repo/repo';
const CI_ENV = { RUNNER_TEMP: '/home/runner/work/_temp', GITHUB_WORKSPACE: '/home/runner/work/repo/repo' };

// ١) /tmp مسموح على الاستضافة — معزول، والتيست مش هيلمس برود
ok(tmpRefusedByGuard('/tmp/abc', HOST_CODE, {}) === false, '/tmp تحت الاستضافة = مسموح');
ok(tmpRefusedByGuard('/tmp', HOST_CODE, {}) === false, '/tmp نفسه مسموح');
ok(tmpRefusedByGuard('/tmp/../tmp/x', HOST_CODE, {}) === false, 'مسار فيه .. بيتحل قبل المقارنة = مسموح');
ok(tmpRefusedByGuard('/tmp/restore-drill-abc', HOST_CODE, {}) === false, 'مجلد دريل تحت /tmp = مسموح');

// ٢) مسار برود مرفوض من كود مش برود
ok(tmpRefusedByGuard('/home/u203575446/domains/dashboard.diziel.app/ops-data', HOST_CODE, {}) === true, 'ops-data بتاع اللوحة = مرفوض');
ok(tmpRefusedByGuard('/home/u203575446/domains/dashboard.diziel.app/hbuilds/versions/x/data', HOST_CODE, {}) === true, 'أي مسار جوه شجرة اللوحة = مرفوض');
ok(tmpRefusedByGuard('/home/u203575446/ops-data', HOST_CODE, {}) === true, 'المسار الميت القديم ops-data = مرفوض');
ok(tmpRefusedByGuard('/home/u203575446/domains/ops.diziel.app/ops-data', HOST_CODE, {}) === true, 'ops.diziel.app = مرفوض');

// ٣) برود على برود = طبيعي، وكود برود + /tmp = قاعدة ظل
ok(tmpRefusedByGuard('/home/u203575446/domains/dashboard.diziel.app/ops-data', PROD_CODE, {}) === false, 'برود شغال على بياناته = مسموح');
ok(tmpRefusedByGuard('/tmp/x', PROD_CODE, {}) === true, 'كود برود + بيانات /tmp = رفض (قاعدة ظل صامتة)');

// ٤) بيئة التيست المعتادة
ok(tmpRefusedByGuard('/home/u203575446/domains/test.diziel.app/ops-data', HOST_CODE, {}) === false, 'مسار التيست المعتاد مش مرفوض');

// ٥) الـCI ما زال شغال
ok(tmpRefusedByGuard('/home/runner/work/_temp/x', CI_CODE, CI_ENV) === false, 'CI: بيانات جوه RUNNER_TEMP = مسموح');
ok(tmpRefusedByGuard('/tmp/x', CI_CODE, CI_ENV) === false, 'CI: /tmp مسموح زي الاستضافة');

// ٦) الملفين اللي بيستخدموا الحارس فعلًا
const fs = require('node:fs');
const path = require('node:path');
for (const f of ['db.js', 'schemaboot.js']) {
  const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  ok(/require\('\.\/ops\/tmpguard'\)/.test(s) && /tmpRefusedByGuard\(DATA_DIR, __dirname\)/.test(s), f + ' بيستخدم الحارس بمكان الكود الحقيقي (__dirname)');
  ok(!/process\.env\.(DZ_)?TMPGUARD/.test(s), f + ': مفيش مفتاح بيئة بيعطّل الحارس');
}

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — حارس البيانات: /tmp مسموح، مسار برود مرفوض');
