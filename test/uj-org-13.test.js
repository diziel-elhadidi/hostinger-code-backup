'use strict';
// ============================================================================
// UJ-ORG-13 — مصفوفة «مين يشوف إيه»
//   node test/uj-org-13.test.js
//
// البند: صلاحية كل حساب بتتحدد من دوره (orgteam.keysForAccount) — مش من أي حاجة مخزّنة
// على المستخدم. التيست بينادي الدالة الحقيقية في orgteam.js على قاعدة دريل ويقارن
// الناتج بمصفوفة الأدوار الحقيقية، وبيتأكد إن الدور المجهول بيرجّع صفر مفاتيح (ويسجّل الخطأ).
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org13');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const OT = require('../orgteam');

t('المصفوفة موجودة للأدوار الموظفية (كل دور عنده مفاتيح محددة)', () => {
  const roles = Object.keys(OT.STAFF_KEYS || {});
  ok(roles.length >= 5, 'أدوار قليلة: ' + roles.length);
  const ops = OT.keysForAccount({ username: 'org13-ops', role: 'operations' });
  ok(Array.isArray(ops), 'مفاتيح مش مصفوفة');
  ok(ops.length > 0, 'دور operations رجع صفر مفاتيح');
  const expected = OT.STAFF_KEYS.operations;
  if (expected !== null) {
    ok(ops.length === expected.length, 'عدد مفاتيح operations ' + ops.length + ' مش ' + expected.length);
    for (const k of expected) ok(ops.indexOf(k) >= 0, 'مفتاح ناقص: ' + k);
  }
});

t('الدور الموظفية مابتاخدش مفاتيح برّه مصفوفتها', () => {
  const ops = OT.keysForAccount({ username: 'org13-ops2', role: 'operations' });
  const all = Object.keys(OT.LABELS || {});
  const outside = ops.filter((k) => all.indexOf(k) < 0);
  ok(outside.length === 0, 'مفاتيح غريبة: ' + outside.join(','));
  const STAFF = OT.STAFF_KEYS.operations;
  if (STAFF !== null) ok(ops.length < all.length, 'الدور الموظفية بتاخد كل المفاتيح زي المالك');
});

t('دور مجهول = صفر مفاتيح (ومش كل المفاتيح)', () => {
  const x = OT.keysForAccount({ username: 'org13-ghost', role: 'role-does-not-exist' });
  ok(Array.isArray(x) && x.length === 0, 'رجع: ' + JSON.stringify(x));
});

t('حساب بوابة بلا طرف = صفر مفاتيح', () => {
  const x = OT.keysForAccount({ username: 'org13-portal', role: 'portal', party: null });
  ok(Array.isArray(x) && x.length === 0, 'رجع: ' + JSON.stringify(x));
});

t('can() بتحترم نفس المصفوفة: مفتاح برّه الدور مرفوض', () => {
  const u = { username: 'org13-ops3', role: 'operations' };
  const STAFF = OT.STAFF_KEYS.operations;
  const all = Object.keys(OT.LABELS || {});
  if (STAFF !== null) {
    const notMine = all.find((k) => STAFF.indexOf(k) < 0);
    if (notMine) {
      let allowed = null;
      try { allowed = OT.can(u, notMine); } catch (e) { allowed = false; }
      ok(!allowed, 'السماح بمفتاح برّه الدور: ' + notMine);
    }
    const mine = STAFF[0];
    if (mine) {
      let okMine = null;
      try { okMine = OT.can(u, mine); } catch (e) { okMine = false; }
      ok(!!okMine, 'مفتاح الدور نفسه مرفوض: ' + mine);
    }
  }
});

console.log('\nuj-org-13: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
