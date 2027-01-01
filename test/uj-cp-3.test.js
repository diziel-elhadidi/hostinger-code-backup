'use strict';
// uj-cp-3.test.js — UJ-CP-3 «مين بيعتمد التعويض» (WP-29)
// لكل نوع مسؤول اعتماد؛ الافتراضي مدير النظام والتنفيذي؛ التخصيص من مدير النظام بس؛ واللي مش مسؤول بيترفض ٤٠٣.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'compapprove'));
const admin = { username: 'boss', role: 'admin' }, exec = { username: 'exec1', role: 'executive' }, ops = { username: 'ops1', role: 'operations' }, acc = { username: 'acc1', role: 'accountant' };
const bad = (fn) => { try { fn(); return null; } catch (e) { return e; } };

ok(JSON.stringify(C.DEFAULT_ROLES) === JSON.stringify(['admin', 'executive']), 'الافتراضي: مدير النظام والتنفيذي', C.DEFAULT_ROLES);
ok(JSON.stringify(C.rolesFor('أي نوع')) === JSON.stringify(['admin', 'executive']), 'نوع من غير تخصيص بياخد الافتراضي', C.rolesFor('أي نوع'));
ok(C.canApprove('تلف بضاعة', admin) === true && C.canApprove('تلف بضاعة', exec) === true, 'المدير والتنفيذي بيعتمدوا', true);
ok(C.canApprove('تلف بضاعة', ops) === false, 'الأوبريشن مابيعتمدش تعويض افتراضيًا', C.canApprove('تلف بضاعة', ops));
let denied = bad(() => C.assertApprover('تلف بضاعة', ops));
ok(denied && denied.status === 403, 'الحارس بيرفض غير المسؤول ٤٠٣', denied && denied.message);
let notAdmin = bad(() => C.setApprovers('تلف بضاعة', ['accountant'], exec));
ok(notAdmin && notAdmin.status === 403, 'تغيير المسؤولين من مدير النظام بس', notAdmin && notAdmin.message);
let noRoles = bad(() => C.setApprovers('تلف بضاعة', [], admin));
ok(noRoles && /واحد على الأقل/.test(noRoles.message), 'من غير مسؤول مرفوض', noRoles && noRoles.message);
let badRole = bad(() => C.setApprovers('تلف بضاعة', ['superuser'], admin));
ok(badRole && /دور غير معروف/.test(badRole.message), 'دور غير معروف مرفوض', badRole && badRole.message);
const s = C.setApprovers('تلف بضاعة', ['accountant'], admin);
ok(s.ok && JSON.stringify(s.roles) === JSON.stringify(['accountant']), 'تخصيص نوع معيّن بيشتغل', s);
ok(C.canApprove('تلف بضاعة', acc) === true && C.canApprove('تلف بضاعة', exec) === false, 'المحاسب بقى مسؤول، والتنفيذي لأ على النوع ده', true);
ok(C.canApprove('تأخير سداد', exec) === true, 'ونوع تاني لسه على الافتراضي', C.canApprove('تأخير سداد', exec));
ok(C.rows().length === 1 && C.rows()[0].kind === 'تلف بضاعة', 'التخصيص بيتسجل في القايمة', C.rows());
ok(C.assertApprover('تلف بضاعة', acc) === true, 'والمحاسب بيعدّي الحارس', true);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
