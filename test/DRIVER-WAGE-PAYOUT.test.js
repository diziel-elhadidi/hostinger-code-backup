'use strict';
// ============================================================================
// P40 · DRIVER-WAGE-PAYOUT (DRIVER-MONEY-MISSING-3-OF-5)
//   المعاينة بتعرض المعادلة والأرقام قبل أي دفع، والنسبة ما بتتغيّرش (١٥٪ من pricelayer).
//   ١) معاينة بنسبة ١٥٪: ١٠٠٠٠ × ١٥٪ = ١٥٠٠
//   ٢) النسبة لسه ٠٫١٥ (مااتغيّرتش)
//   ٣) أجرة مكتوبة بيد المالك (٢٠٠٠) هي اللي تمشي
//   ٤) سداد ٥٠٠ ⇒ المتبقي ١٠٠٠
//   ٥) سداد أكبر من المتبقي ⇒ ٤٠٠
//   ٦) مصروف الطريق ٣٥٠ بيتسجل وما بيغيّرش الأجرة
//   ٧) غير الموظف ⇒ ٤٠٣
//   node test/DRIVER-WAGE-PAYOUT.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('drvwage');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const PL = require(path.join(ROOT, 'pricelayer'));
const W = require(path.join(ROOT, 'driverwage'));

// النولون من نفس حساب compute: qtyS × s_rate (الحمولة × سعر المورد)
D.db.prepare("INSERT INTO operations(code,driver,status,s_rate,qty_plan) VALUES(?,?,?,?,?)").run('OP-W1', 'DRV-1', 'تم التسليم', 1000, 10);
D.db.prepare("INSERT INTO operations(code,driver,status,s_rate,qty_plan) VALUES(?,?,?,?,?)").run('OP-W2', 'DRV-2', 'تم التسليم', 1000, 10);

const staff = { id: 1, role: 'operations', username: 'qa.ops' };
const portal = { id: 5, role: 'portal', username: 'drv1' };

(async () => {
  try {
    const p1 = W.preview('OP-W1');
    ok(p1.wage === 1500 && p1.source === 'pct', '١) معاينة: ١٠٠٠٠ × ١٥٪ = ١٥٠٠', JSON.stringify({ wage: p1.wage, source: p1.source }));
    ok(/10000/.test(p1.equation) && /1500/.test(p1.equation), '١ب) المعادلة مكتوبة بالأرقام قبل الدفع', p1.equation);
    ok(PL.driverPct() === 0.15, '٢) النسبة مااتغيّرتش (٠٫١٥)', String(PL.driverPct()));

    D.db.prepare('UPDATE operations SET driver_wage=? WHERE code=?').run(2000, 'OP-W2');
    const p2 = W.preview('OP-W2');
    ok(p2.wage === 2000 && p2.source === 'manual', '٣) أجرة مكتوبة بيد المالك (٢٠٠٠) هي اللي تمشي', JSON.stringify({ wage: p2.wage, source: p2.source }));

    const paid = W.pay({ op: 'OP-W1', amount: 500, method: 'كاش' }, staff);
    ok(paid.remaining === 1000 && paid.paid === 500, '٤) سداد ٥٠٠ ⇒ المتبقي ١٠٠٠', JSON.stringify({ paid: paid.paid, remaining: paid.remaining }));

    let code = 0;
    try { W.pay({ op: 'OP-W1', amount: 6000 }, staff); } catch (e) { code = e.status; }
    ok(code === 400, '٥) سداد أكبر من المتبقي ⇒ ٤٠٠', String(code));

    const re = W.roadExpense({ op: 'OP-W1', amount: 350 }, staff);
    const p3 = W.preview('OP-W1');
    ok(re.road_expense === 350 && p3.road_expense === 350 && p3.wage === 1500, '٦) مصروف الطريق ٣٥٠ اتسجل وما غيّرش الأجرة', JSON.stringify({ road: p3.road_expense, wage: p3.wage }));

    let code2 = 0;
    try { W.pay({ op: 'OP-W1', amount: 100 }, portal); } catch (e) { code2 = e.status; }
    ok(code2 === 403, '٧) غير الموظف ⇒ ٤٠٣', String(code2));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT DRIVER-WAGE-PAYOUT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
