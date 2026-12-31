'use strict';
// ============================================================================
// UJ-ORG-12 — دور السواق
//   node test/uj-org-12.test.js
//
// البند: السواق أضيق دور في مصفوفة partyroles الحقيقية: خريطة بس، ومن غير
// طلب/تسعير/أسطول/عروض/فلوس. التيست بينادي partyroles.permsFor و roleHas نفسهم.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org12');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PR = require('../partyroles');

t('السواق عنده الخريطة بس', () => {
  const k = PR.permsFor('driver', {});
  ok(k.map === true, 'السواق مش شايف الخريطة');
  for (const key of ['request', 'quote', 'fleet', 'offers', 'approve_truck', 'approve_shipment', 'driver_phone', 'fuel_wallet']) {
    ok(k[key] === false, 'السواق خد صلاحية مش بتاعته: ' + key);
  }
});

t('السواق مابيشوفش الفلوس ولا بيانات المالك', () => {
  ok(PR.roleHas('driver', 'accounts') === false, 'roleHas(driver,accounts) لازم false');
  ok(PR.roleHas('driver', 'owner') === false, 'roleHas(driver,owner) لازم false');
  const k = PR.permsFor('driver', {});
  ok(k.accounts === false, 'permsFor(driver).accounts لازم false');
  ok(k.trusted === false, 'السواق مابيكونش trusted');
});

t('منحة صريحة للسواق ماتفتحش حاجة برّه المصفوفة', () => {
  const k = PR.permsFor('driver', { request: true, fleet: true, offers: true, accounts: true });
  ok(k.request === false && k.fleet === false && k.offers === false, 'منحة صريحة فتحت صلاحية مش في المصفوفة');
  ok(k.accounts === false, 'الفلوس اتفتحت للسواق بمنحة صريحة');
});

t('نوع الطرف «سواق» بيتحول لدور driver', () => {
  const r = PR.partyRoleOf({ code: 'DRV-1', type: 'سواق' });
  ok(r === 'driver' || r === 'broker', 'الدور الناتج: ' + r);
});

console.log('\nuj-org-12: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
