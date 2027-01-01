'use strict';
// UJ-EXP-07 — مين يتحمل المصروف: مسؤول افتراضي لكل نوع + تحويل بموافقة + سجل مين حوّل لمين.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3aexp07-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok UJ-EXP-07: ' + l); } else { fail++; console.log('x UJ-EXP-07: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const EB = require(path.join(ROOT, 'expbearer'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));
ok('مسؤول افتراضي لمصاريف الطريق = على العميل', EB.defaultFor('كارتة الطريق') === 'على العميل', EB.defaultFor('كارتة الطريق'));
ok('مسؤول افتراضي لباقي المصاريف = على الشركة', EB.defaultFor('كهربا') === 'على الشركة', EB.defaultFor('كهربا'));
const exp = code(D.insert('expenses', { date: '2026-12-02', category: 'كارتة الطريق', amount: 500, details: 'كارتة' }, 'test'));
let e1 = null; try { EB.request({ username: 'acc1', role: 'accountant' }, exp, 'على الشركة', 'قصير', null); } catch (e) { e1 = e; }
ok('سبب أقل من ١٠ حروف = مرفوض', !!e1 && /سبب/.test(String(e1.message)), e1 && e1.message);
let e2 = null; try { EB.request({ username: 'acc1', role: 'accountant' }, exp, 'على العميل', 'المصروف ده على العميل مش الشركة', null); } catch (e) { e2 = e; }
ok('تحويل لنفس الطرف = مرفوض', !!e2 && /بالفعل/.test(String(e2.message)), e2 && e2.message);
const r = EB.request({ username: 'acc1', role: 'accountant' }, exp, 'على الشركة', 'الشركة قالت تتحملها المرة دي', null);
ok('طلب تحويل بموافقة اتسجل', !!(r && (r.id || r.transfer || r.ok !== false)), JSON.stringify(r).slice(0, 120));
const list = EB.transfersOf(exp);
ok('السجل فيه حركة واحدة معلّقة', Array.isArray(list) && list.length === 1, Array.isArray(list) ? list.length : list);
let e3 = null; try { EB.request({ username: 'acc1', role: 'accountant' }, exp, 'على المورد', 'تحويل تاني على نفس المصروف المفتوح', null); } catch (e) { e3 = e; }
ok('طلب تاني على نفس المصروف المفتوح = مرفوض', !!e3 && /مفتوح/.test(String(e3.message)), e3 && e3.message);
console.log('g3a-UJ-EXP-07: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
