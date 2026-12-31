'use strict';
// ============================================================================
// UJ-ORG-19 · UJ-ORG-20 · UJ-ORG-21 — أدوار فريق الوكيل/المالك في الماليات
//   node test/uj-org-19.test.js
//
//   UJ-ORG-19  دور «محاسب»: يسجّل قيود/مصروفات/دفعات ويشوف الحسابات
//   UJ-ORG-20  دور «مراجع»: قراءة فقط لكل الماليات من غير أي كتابة
//   UJ-ORG-21  ممنوع أي عضو يسجّل قيد/مصروف/دفعة من غير صلاحية محاسب
//
// التيست بينادي orgteam.keysForAccount و orgteam.can الحقيقيتين على مصفوفة الأدوار.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org19');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const OT = require('../orgteam');
const keys = (role) => OT.keysForAccount({ username: 'org19-' + role, role: role });

t('UJ-ORG-19: المحاسب بيسجّل ويشوف الحسابات', () => {
  const k = keys('accountant');
  ok(k.indexOf('accountant') >= 0, 'المحاسب مش عنده مفتاح accountant: ' + JSON.stringify(k));
  ok(k.indexOf('finance_read') >= 0, 'المحاسب مش شايف الماليات');
  ok(k.indexOf('accounts') >= 0, 'المحاسب مش شايف الحسابات');
});

t('UJ-ORG-20: المراجع قراءة فقط', () => {
  const k = keys('reviewer');
  ok(k.indexOf('finance_read') >= 0, 'المراجع مش شايف الماليات');
  ok(k.indexOf('accounts') >= 0, 'المراجع مش شايف الحسابات');
  ok(k.indexOf('accountant') < 0, 'المراجع عنده صلاحية كتابة (accountant): ' + JSON.stringify(k));
});

t('UJ-ORG-21: عضو من غير صلاحية محاسب مايقدرش يسجّل', () => {
  for (const role of ['operations', 'ops_mgr', 'fleet_mgr', 'sales', 'data']) {
    const k = keys(role);
    ok(k.indexOf('accountant') < 0, 'الدور ' + role + ' عنده accountant');
    let can = null;
    try { can = OT.can({ username: 'org19-' + role, role: role }, 'accountant'); } catch (e) { can = false; }
    ok(!can, 'can(' + role + ',accountant) سمح بالكتابة');
  }
});

t('UJ-ORG-21: مفيش دور موظفية بياخد الكتابة غير المحاسب/مدير الحسابات', () => {
  const writers = [];
  for (const role of Object.keys(OT.STAFF_KEYS)) {
    const k = keys(role);
    if (k.indexOf('accountant') >= 0) writers.push(role);
  }
  const unexpected = writers.filter((r) => ['accountant', 'acc_mgr', 'admin', 'executive', 'agent'].indexOf(r) < 0);
  ok(unexpected.length === 0, 'أدوار بتكتب من غير حقها: ' + unexpected.join(','));
});

console.log('\nuj-org-19: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
