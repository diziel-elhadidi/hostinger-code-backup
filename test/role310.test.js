'use strict';
// بند ٣١٠: الأدوار الأربعة (مدير مبيعات/تشغيل/حسابات/أسطول) معطّلة من شاشة المستخدمين — عرض فقط، ومفيش حذف صف.
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const R = require('../roles');

const FOUR = ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr'];
ok('the four roles are the disabled list', JSON.stringify(R.DISABLED_ROLES) === JSON.stringify(FOUR), JSON.stringify(R.DISABLED_ROLES));
FOUR.forEach((r) => ok('isDisabledRole(' + r + ')', R.isDisabledRole(r) === true));
['admin', 'executive', 'sales', 'operations', 'accountant', 'data', 'driver', 'portal'].forEach((r) => ok('isDisabledRole(' + r + ') is false', R.isDisabledRole(r) === false));

const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const line = (srv.split('\n').find((l) => l.includes('isDisabledRole(b.role)')) || '');
ok('users route refuses a disabled role', /isDisabledRole\(b\.role\)/.test(line) && /throw bad\('[^']+'/.test(line), line.slice(0, 160));   // الفحص على السلوك: حارس + رسالة، مش على لهجة النص
ok('an existing account keeps its disabled role', /_curRole/.test(line) && /_curRole === b\.role/.test(line), line.slice(0, 240));
// 2026-12-18: مصدر القايمة بقى salesflag (نفس قايمة roles.DISABLED_ROLES) — الفحص على المعنى مش على اسم الملف
ok('meta ships the disabled list to the screen', /roles_disabled:\s*require\('\.\/(roles|salesflag)'\)\.(DISABLED_ROLES|disabledRoles\(\))/.test(srv));

const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok('users screen reads roles_disabled', /roles_disabled/.test(app));
ok('disabled roles still shown as options', /disabled: \(S\.meta\.roles_disabled \|\| \[\]\)\.includes\(k\)/.test(app));
ok('existing account with a disabled role is read-only', /if \(u && \(S\.meta\.roles_disabled \|\| \[\]\)\.includes\(u\.role\)\) \{ rl\.disabled = true;/.test(app));

console.log('\n310: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
