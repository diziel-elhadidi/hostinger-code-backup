'use strict';
// test/data-tmp-ci.test.js — حارس قاعدة البيانات تحت /tmp: الرفض على الاستضافة، والاستثناء الضيّق في الـCI.
//   node test/data-tmp-ci.test.js
const { tmpRefusedByGuard } = require('../ops/tmpguard');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const HOST_CODE = '/home/u203575446/domains/test.diziel.app/nodejs';
const CI_CODE = '/home/runner/work/repo/repo';
const CI_ENV = { RUNNER_TEMP: '/home/runner/work/_temp', GITHUB_WORKSPACE: '/home/runner/work/repo/repo' };

// ١) على الاستضافة: /tmp مرفوض دايمًا، حتى لو متغيّرات الـCI موجودة
ok(tmpRefusedByGuard('/tmp/abc', HOST_CODE, CI_ENV) === true, 'استضافة + /tmp = رفض (حتى مع متغيّرات الـCI)');
ok(tmpRefusedByGuard('/tmp', HOST_CODE, {}) === true, '/tmp نفسه مرفوض على الاستضافة');
ok(tmpRefusedByGuard('/home/u203575446/domains/test.diziel.app/ops-data', HOST_CODE, {}) === false, 'مسار الاستضافة المعتاد مش مرفوض');

// ٢) الـCI: مسموح بس لما الكود تحت /home/runner/work والبيانات جوه RUNNER_TEMP/GITHUB_WORKSPACE
ok(tmpRefusedByGuard('/home/runner/work/_temp/x', CI_CODE, CI_ENV) === false, 'CI: بيانات جوه RUNNER_TEMP = مسموح');
ok(tmpRefusedByGuard('/home/runner/work/repo/repo/x', CI_CODE, CI_ENV) === false, 'CI: بيانات جوه GITHUB_WORKSPACE = مسموح');
ok(tmpRefusedByGuard('/tmp/x', CI_CODE, CI_ENV) === true, 'CI: بيانات في /tmp برّه RUNNER_TEMP = رفض');
ok(tmpRefusedByGuard('/tmp/x', CI_CODE, {}) === true, 'كود الـCI ومسار /tmp من غير RUNNER_TEMP/GITHUB_WORKSPACE = رفض');
ok(tmpRefusedByGuard('/tmp/x', HOST_CODE, CI_ENV) === true, 'مسار /tmp مع كود الاستضافة = رفض (متغيّرات الـCI مش كفاية)');
ok(tmpRefusedByGuard('/tmp/../home/runner/work/_temp/y', CI_CODE, CI_ENV) === false, 'مسار فيه .. بيتحل قبل المقارنة = مسموح');

// ٣) الملفين اللي بيستخدموا الحارس فعلًا
const fs = require('node:fs');
const path = require('node:path');
for (const f of ['db.js', 'schemaboot.js']) {
  const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  ok(/require\('\.\/ops\/tmpguard'\)/.test(s) && /tmpRefusedByGuard\(DATA_DIR, __dirname\)/.test(s), f + ' بيستخدم الحارس بمكان الكود الحقيقي (__dirname)');
  ok(!/process\.env\.(DZ_)?TMPGUARD/.test(s), f + ': مفيش مفتاح بيئة بيعطّل الحارس');
}

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — حارس /tmp: رفض على الاستضافة، استثناء ضيّق في الـCI');
