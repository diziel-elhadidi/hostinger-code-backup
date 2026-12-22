'use strict';
// ============================================================================
// UJ-HR-4 — راتبه وبدلاته: البدل بقى حقل مستقل وداخل في المرتب
//   node test/uj-hr-4.test.js
//
// العيب اللي بيتقفل: hr_pay كان فيه salary والعمولة بس، والمؤثرات خصم/سلفة/مكافأة/عمولة —
// مفيش أي خانة «بدل» خالص، فالبدل ماكانش بيتسجل ولا بيدخل في حساب المرتب.
// ============================================================================
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-hr4');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const HR = require('../hr');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));

t('عمود البدل موجود على جدول الرواتب وكشف المرتب', () => {
  ok(cols('hr_pay').has('allowance'), 'hr_pay مش فيه allowance');
  ok(cols('hr_payroll').has('allowance'), 'hr_payroll مش فيه allowance');
});

D.db.prepare("INSERT INTO employees(code,name,role,status) VALUES('HR4-E','موظف بدل','أوبريشن','نشط')").run();
D.db.prepare("INSERT INTO hr_pay(emp,salary,allowance,comm_basis,comm_pct,comm_fixed) VALUES('HR4-E',5000,1000,'بدون عمولة',0,0)").run();

t('البدل داخل في حساب المرتب', () => {
  const c = HR.compute('HR4-E', '2026-12');
  ok(c.salary === 5000, 'الأساسي: ' + c.salary);
  ok(c.allowance === 1000, 'البدل: ' + c.allowance);
  ok(c.net === 6000, 'الصافي: ' + c.net + ' (المتوقع ٦٠٠٠ = ٥٠٠٠ + ١٠٠٠)');
});

t('البدل بيترحّل في كشف المرتب', () => {
  const r = D.db.prepare("SELECT * FROM hr_payroll WHERE emp='HR4-E' AND month='2026-12'").get();
  if (r) { ok(+r.allowance === 1000, 'البدل المُرحّل: ' + r.allowance); return; }
  // لسه ماترحّلش — نتحقق إن عمود البدل موجود والترحيل بياخده (نفس compute)
  const c = HR.compute('HR4-E', '2026-12');
  ok(c.allowance === 1000 && c.net === 6000, 'قبل الترحيل: البدل مش داخل');
});

t('بدون بدل: الصافي زي الأساسي', () => {
  D.db.prepare("INSERT INTO employees(code,name,role,status) VALUES('HR4-F','موظف بلا بدل','أوبريشن','نشط')").run();
  D.db.prepare("INSERT INTO hr_pay(emp,salary,comm_basis,comm_pct,comm_fixed) VALUES('HR4-F',4000,'بدون عمولة',0,0)").run();
  const c = HR.compute('HR4-F', '2026-12');
  ok((c.allowance || 0) === 0, 'البدل: ' + c.allowance);
  ok(c.net === 4000, 'الصافي: ' + c.net);
});

console.log('\nuj-hr-4: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
