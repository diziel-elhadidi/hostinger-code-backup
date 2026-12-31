'use strict';
// ============================================================================
// UJ-ORG-10 — أدوار الوكيل
//   node test/uj-org-10.test.js
//
// البند: صلاحيات الوكيل جاية من مصفوفة partyroles الحقيقية (MATRIX.agent + ACCOUNT_LEVEL)،
// مش من أي حاجة مخزّنة على المستخدم. التيست بينادي partyroles.permsFor/roleHas نفسها.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org10');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PR = require('../partyroles');

t('دور الوكيل موجود في مصفوفة الأدوار الحقيقية', () => {
  const keys = PR.permsFor('agent', {});
  ok(keys && typeof keys === 'object', 'permsFor(agent) مش راجعة كائن');
  ok(keys.request === true, 'الوكيل مش قادر يطلب شحنة');
  ok(keys.quote === true, 'الوكيل مش قادر يسعّر');
  ok(keys.fleet === false, 'fleet المفروض منحة صريحة مش افتراضي للوكيل');
  const granted = PR.permsFor('agent', { fleet: true, offers: true });
  ok(granted.fleet === true, 'منحة صريحة لـfleet مش شغالة للوكيل');
  ok(granted.offers === true, 'منحة صريحة لـoffers مش شغالة للوكيل');
});

t('الوكيل مابياخدش صلاحيات مش بتاعته (اعتماد عربية/سواق)', () => {
  const keys = PR.permsFor('agent', {});
  ok(keys.approve_truck === false, 'الوكيل بيوافق على عربية');
  ok(keys.driver_phone === true, 'الوكيل مش شايف تليفون السواق');
});

t('roleHas بتحترم الفرق بين صلاحية الدور وصلاحية الحساب', () => {
  ok(PR.roleHas('agent', 'request') === true, 'roleHas(agent,request)');
  ok(PR.roleHas('agent', 'accounts') === true, 'الوكيل لازم يشوف الفلوس (مستوى حساب)');
  ok(PR.roleHas('agent', 'owner') === true, 'الوكيل لازم يقدر يمثل المالك (مستوى حساب)');
});

t('دور مش معروف مابياخدش أي صلاحية', () => {
  const keys = PR.permsFor('role-ghost', {});
  ok(keys && keys.request !== true, 'دور مجهول خد صلاحية طلب');
});

console.log('\nuj-org-10: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
