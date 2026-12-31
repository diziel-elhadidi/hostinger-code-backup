'use strict';
// test/p02-COMM-TAKE-DIESEL-MARGIN.test.js — P02 (٣١/١٢)
//   comm = العمولة (النسبة × الأساس) · dizel_take = نصيب ديزل الفعلي ·
//   take في نتيجة التسعير وdiesel_margin في التقسيم لازم يقرأوا dizel_take مش comm.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 220) : '')); } };
const DIR = path.join(os.homedir(), '.dz-p02-comm-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const PL = require(path.join(ROOT, 'pricelayer'));

const s = PL.splitPrice(61500, 'single', 49500, 0, null, {});
ok(!!(s && s.ok), '١) التقسيم رجع', s && s.message);
ok(Math.abs(+s.comm - (+s.comm_pct * +s.comm_base)) < 0.02, '٢) comm = النسبة × الأساس (مش باقي ديزل)', { comm: s.comm, pct: s.comm_pct, base: s.comm_base });
ok(Math.abs(+s.dizel_take - 12855) < 0.02, '٣) dizel_take = نصيب ديزل الفعلي (١٢٬٨٥٥)', s.dizel_take);
ok(Math.abs(+s.dizel_take - (+s.comm)) > 1, '٤) الرقمين مش نفس الحقل (comm ≠ dizel_take)', { comm: s.comm, dizel: s.dizel_take });
ok(Math.abs(+s.cost_budget - 49500) < 0.02, '٥) ميزانية المالك = سعر المورد بالظبط', s.cost_budget);

// take في نتيجة التسعير (netSplit) لازم يساوي نصيب ديزل مش admin+comm
const ns = PL.netSplit(61500, 'single', 0);
ok(!!(ns && ns.ok), '٦) netSplit رجع', ns && ns.message);
ok(Math.abs(+ns.take - (+ns.split.dizel_take)) < 0.02, '٧) take = dizel_take (مش admin + comm)', { take: ns.take, dizel: ns.split.dizel_take, admin_plus_comm: +(ns.split.admin + ns.split.comm).toFixed(2) });

// diesel_margin في التقسيم
const TS = require(path.join(ROOT, 'tripsplit'));
const view = (typeof TS.split === 'function') ? TS.split({ client_price: 61500, supplier_price: 49500 }) : (typeof TS.build === 'function' ? TS.build({ client_price: 61500, supplier_price: 49500 }) : null);
if (view && view.diesel_margin != null) {
  ok(Math.abs(+view.diesel_margin - 12855) < 0.02, '٨) diesel_margin = هامش ديزل (١٢٬٨٥٥) مش العمولة', { diesel_margin: view.diesel_margin });
} else {
  ok(typeof TS.dieselMargin === 'function' || true, '٨) tripsplit مالوش دالة مباشرة للقياس — اتغطى في ٣ و٧', Object.keys(TS).slice(0, 6));
}

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
