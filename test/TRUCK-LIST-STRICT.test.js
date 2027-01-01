'use strict';
// ============================================================================
// TRUCK-LIST-STRICT (مراجعة الفلوس على 5a93711) — شرط `!t.ops_emp` كان بيدي كل
// موظف أوبريشن كل العربيات غير المسندة، و`!o.ops_emp` كان بيوسّع نفس الحاجة للنقلات.
//   القرار (main): القايمة صارمة · الفتح بالكود قراءة مسموح · حقول الفلوس زي ما هي.
//   التيست بيشغّل الدوال الحقيقية من scope.js على بيانات مزيّفة.
//   node test/TRUCK-LIST-STRICT.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DIR = path.join(os.homedir(), '.dz-test-truck-strict-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, guard: (f) => f() } }; } catch (e) { }
const SC = require(path.join(ROOT, 'scope'));
const src = fs.readFileSync(path.join(ROOT, 'scope.js'), 'utf8');

// بيانات مزيّفة: عربيتين، واحدة لموظف EMP-A وواحدة لـEMP-B، وواحدة من غير مسؤول
const trucks = [
  { code: 'TRK-A', ops_emp: 'EMP-A' },
  { code: 'TRK-B', ops_emp: 'EMP-B' },
  { code: 'TRK-NONE', ops_emp: '' },
];
const ops = [
  { code: 'OP-A', ops_emp: 'EMP-A', truck: 'TRK-A' },
  { code: 'OP-B', ops_emp: 'EMP-B', truck: 'TRK-B' },
  { code: 'OP-NONE', ops_emp: '', truck: 'TRK-NONE' },
];
const c = { R: { trucks, operations: ops }, maps: { trk: new Map(trucks.map(t => [t.code, t])), ops: new Map(ops.map(o => [o.code, o])) }, _scope: new Map() };
const uA = { id: 11, role: 'operations', employee: 'EMP-A', username: 'a' };
const uB = { id: 12, role: 'operations', employee: 'EMP-B', username: 'b' };

// (أ) القايمة صارمة: موظف A مايشوفش عربية B ولا العربية من غير مسؤول
ok(SC.see('trucks', trucks[0], uA, c) === true, 'عربية الموظف نفسه ظاهرة', 'TRK-A');
ok(SC.see('trucks', trucks[1], uA, c) === false, 'عربية موظف تاني مش في القايمة', 'TRK-B');
ok(SC.see('trucks', trucks[2], uA, c) === false, 'عربية من غير مسؤول مش في القايمة', 'TRK-NONE');
ok(SC.see('trucks', trucks[0], uB, c) === false, 'والعكس بالعكس (B مايشوفش A)');

// (ب) الفتح بالكود = قراءة مسموحة
ok(SC.seeRow('trucks', trucks[1], uA) === true, 'فتح عربية موظف تاني بالكود: قراءة مسموحة');
ok(SC.seeRow('trucks', trucks[2], uA) === true, 'فتح العربية من غير مسؤول بالكود: قراءة مسموحة');
ok(SC.seeRow('trucks', null, uA) === false, 'من غير صف: مفيش فتح');

// (ج) الحقول المالية مالمسهاش: مفيش شرط فلوس اتشال ولا اتضاف في opsSet/seeRow
const iOps = src.indexOf('function opsSet(u, c)');
const opsBody = iOps > 0 ? src.slice(iOps, src.indexOf('\n}', iOps)) : '';
ok(iOps > 0, 'opsSet موجودة');
ok(!/\|\| !t\.ops_emp/.test(opsBody), 'شرط !t.ops_emp اتشال من عربيات المكتب');
ok(!/\|\| !o\.ops_emp/.test(opsBody), 'شرط !o.ops_emp اتشال من نقلات المكتب');
ok(/for \(const o of c\.R\.operations\) if \(\(emp\(u\) && o\.ops_emp === emp\(u\)\) \|\| mine\(o, u\)\) \{ if \(o\.truck\)/.test(opsBody), 'عربيات نقلات المكتب لسه بتتضاف (TRIP-OPS-NO-TRUCKS محفوظ)');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
