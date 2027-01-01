'use strict';
// test/UJ-OPS-01.test.js — «دخول مكتب التشغيل — الموظف بيشوف شغله بس»
// شرط الإقفال: دليل — شحنة #1، خطوة الطلب، مكتب التشغيل.
// بيقيس scope.operations: موظف التشغيل بيشوف النقلات المسندة له + اللي لسه من غير مسؤول،
// ومابيشوفش نقلات موظف تاني. والمسؤول (lead) والمحاسب بيشوفوا الكل.
const path = require('node:path'); const os = require('node:os'); const fs = require('node:fs');
const N = require('./_named')('UJ-OPS-01');
const DIR = path.join(os.homedir(), '.dz-test-ujops01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const SC = require('../scope');
const ctx = () => ({ R: { trucks: [], operations: [], offers: [], parties: [] }, maps: { off: new Map(), par: new Map(), trk: new Map() } });
const OP_A = { code: 'OP-A', ops_emp: 'EMP-A', created_by: 'u-a' };
const OP_B = { code: 'OP-B', ops_emp: 'EMP-B', created_by: 'u-b' };
const OP_NONE = { code: 'OP-N', ops_emp: '', created_by: 'u-x' };
const uA = { id: 1, username: 'u-a', role: 'operations', employee: 'EMP-A' };
const lead = { id: 2, username: 'u-lead', role: 'operations', lead: true, employee: 'EMP-L' };
const acc = { id: 3, username: 'u-acc', role: 'accountant' };
(async () => {
  const t = D.now();
  // مفيش صفوف موظفين مطلوبة: empScope بيرجع null لما مفيش صف ⇒ مفيش تقييد مشاريع في الفحص ده
  D.bump();
  const c1 = ctx(), c2 = ctx(), c3 = ctx();
  N.ok(SC.see('operations', OP_A, uA, c1) === true, '١) الموظف بيشوف النقلة المسندة له', {});
  N.ok(SC.see('operations', OP_NONE, uA, c1) === true, '٢) النقلة اللي لسه من غير مسؤول بتظهر للمكتب', {});
  N.ok(SC.see('operations', OP_B, uA, c1) === false, '٣) مابيشوفش نقلة موظف تاني', {});
  N.ok(SC.see('operations', OP_A, lead, c2) === true && SC.see('operations', OP_B, lead, c2) === true, '٤) مسؤول المكتب بيشوف الكل', {});
  N.ok(SC.see('operations', OP_B, acc, c3) === true, '٥) المحاسب بيشوف الكل (كشوف الحساب)', {});
  const drv = { id: 4, username: 'u-drv', role: 'driver' };
  N.ok(SC.see('operations', OP_A, drv, ctx()) === false, '٦) السواق مش داخل مكتب التشغيل', {});
  N.done();
})().catch((e) => { console.log('✗ x UJ-OPS-01: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
