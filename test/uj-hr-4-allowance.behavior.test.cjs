'use strict';
// ============================================================================
// UJ-HR-4 — البدل عمود مستقل في المرتب
//   العيب: البدل ماكانش ليه عمود، فمرتب الموظف كان بيطلع ناقص البدل (صافي أقل من المستحق).
//   القياس سلوكي: بنحفظ مرتب ١٠٬٠٠٠ + بدل ١٬٥٠٠، وبنقرا صافي المرتب المحسوب للشهر.
//   الإصلاح: 11ff9503 · الأب: 11ff9503^
//   node test/uj-hr-4-allowance.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('hr4-allowance-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'UJ-HR-4';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const HR = require('../hr');
try { HR.ensureEmployee && HR.ensureEmployee('EMP-HR4', 'موظف البدل'); } catch (e) { }
let savedWithAllowance = true;
try {
  D.db.prepare("INSERT OR REPLACE INTO hr_pay(emp,salary,allowance,comm_basis,comm_pct,comm_fixed) VALUES(?,?,?,?,?,?)").run('EMP-HR4', 10000, 1500, 'لا شيء', 0, 0);
} catch (e) {
  savedWithAllowance = false;
  try { D.db.prepare("INSERT OR REPLACE INTO hr_pay(emp,salary,comm_basis,comm_pct,comm_fixed) VALUES(?,?,?,?,?)").run('EMP-HR4', 10000, 'لا شيء', 0, 0); } catch (e2) { }
}
let p = null, err = null;
try { p = HR.compute('EMP-HR4', '2026-12'); } catch (e) { err = e; }
ok('المرتب بيتحسب', !!p, err && (err.message || String(err)));
ok('صافي المرتب ١١٬٥٠٠ (١٠٬٠٠٠ + ١٬٥٠٠ بدل)', !!p && Number(p.net) === 11500, p && { net: p.net, salary: p.salary, allowance: p.allowance });
ok('الأساس ١٠٬٠٠٠ زي ما دخل', !!p && Number(p.salary) === 10000, p && p.salary);
ok('البدل ظاهر في المرتب (١٥٠٠)', !!p && Number(p.allowance) === 1500, p && p.allowance);
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
