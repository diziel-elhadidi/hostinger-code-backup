'use strict';
// uj-proj-01-3-sharp.test.js — UJ-PROJ-01-3 «مين بينشئ المشروع»
// الإنشاء متاح لكل الأدوار المسجّلة، والحذف لمدير النظام بس، والمنشئ بيتسجل على المشروع.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const M = require(path.join(ROOT, 'meta'));
const P = M.entities.projects;
const f = (n) => (P && P.fields ? P.fields.find((x) => x.k === n) : null);
ok(!!P, 'كيان المشاريع موجود', !!P);
ok(JSON.stringify(P.create) === JSON.stringify(M.ALL), 'الإنشاء متاح لكل الأدوار (ALL)', P.create);
ok(Array.isArray(P.del) && P.del.length === 1 && P.del[0] === 'admin', 'الحذف لمدير النظام بس', P.del);
const by = f('created_by_name');
ok(!!by && by.noform === true, '«أنشأه» حقل بيتسجل تلقائيًا مش في الفورم', by && by.noform);
ok(!!f('manager') && f('manager').ref === 'employees', 'مسؤول المشروع مربوط بالموظفين', f('manager') && f('manager').ref);
ok(!!f('client') && f('client').ref === 'parties', 'والمشروع تابع لعميل واحد من الأطراف', f('client') && f('client').ref);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
