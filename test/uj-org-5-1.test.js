'use strict';
// ============================================================================
// UJ-ORG-5.1 — نطاق النقلات (scope=trip) في تفويض المالك
//   node test/uj-org-5-1.test.js
//
// البند: التفويض ليه نطاق — الحساب كله · عربية بعينها · رحلة بعينها.
// التيست بينادي ownerdelegation.matchScope الحقيقية ويتأكد إن نطاق النقلات
// بيطابق النقلة بعينها بس (وبتجاهل حالة الحروف)، ومابيغطيش نقلة تانية ولا العربية.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org51');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const OD = require('../ownerdelegation');

t('نطاق النقلات بيطابق النقلة بعينها', () => {
  const row = { scope: 'trip', scope_code: 'OP-2026-557' };
  ok(OD.matchScope(row, { scope: 'trip', code: 'OP-2026-557' }) === true, 'النقلة نفسها ماطابقتش');
});

t('النطاق بيتجاهل حالة الحروف', () => {
  const row = { scope: 'trip', scope_code: 'op-2026-557' };
  ok(OD.matchScope(row, { scope: 'trip', code: 'OP-2026-557' }) === true, 'الحروف الكبيرة/الصغيرة كسرت المطابقة');
});

t('نطاق النقلة مايغطيش نقلة تانية', () => {
  const row = { scope: 'trip', scope_code: 'OP-2026-557' };
  ok(OD.matchScope(row, { scope: 'trip', code: 'OP-2026-558' }) === false, 'غطى نقلة تانية');
});

t('نطاق النقلة مايغطيش نطاق تاني (عربية/حساب)', () => {
  const row = { scope: 'trip', scope_code: 'OP-2026-557' };
  ok(OD.matchScope(row, { scope: 'truck', code: 'OP-2026-557' }) === false, 'غطى نطاق العربية');
  ok(OD.matchScope(row, { scope: 'account', code: 'OP-2026-557' }) === false, 'غطى الحساب كله');
});

t('نطاق العربية مايغطيش نقلة بنفس الكود', () => {
  const row = { scope: 'truck', scope_code: 'TR-001' };
  ok(OD.matchScope(row, { scope: 'truck', code: 'TR-001' }) === true, 'العربية نفسها ماطابقتش');
  ok(OD.matchScope(row, { scope: 'trip', code: 'TR-001' }) === false, 'نطاق العربية غطى نقلة');
});

console.log('\nuj-org-5-1: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
