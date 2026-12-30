'use strict';
// uj-exp-04-sharp.test.js — UJ-EXP-04 «تسجيل تعبئة السولار»: التعبئة بتتسجل باللتر والسعر والإجمالي (لازم يساوي لتر×سعر)
// والعداد لازم يزيد، والتعبئة الغلط بترجع ٤٠٠، والتعبئة بتتسجل على العربية الصح بس.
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
const D = require(path.join(ROOT, 'db'));




const F = require(path.join(ROOT, 'fuel'));
F.ensureTables();
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const T1 = { code: 'E1', head_plate: 'س و ١', supplier: 'SUP1', expense_cap: 0 };
const c = { R: { trucks: [T1], operations: [] }, maps: { trk: new Map([['E1', T1]]) } };
let prepared = [];
const ctx = {
  bad: (m) => { const e = new Error(m); e.status = 400; return e; },
  nf: (m) => { const e = new Error(m); e.status = 404; return e; },
  prepare: (table, row) => { prepared.push({ table, row }); return { out: row }; },
};
const u = { id: 1, username: 'سواق', name: 'سواق' }, party = { code: 'SUP1' };
const r = F.addFill(ctx, u, party, 'supplier', c, { truck: 'E1', liters: 100, price: 15, total: 1500, odometer: 1000, station: 'محطة أ' });
ok(r && r.code && r.total === 1500, 'التعبئة اتسجلت بإجمالي ١٥٠٠', r);
const row = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(r.code);
ok(row && +row.liters === 100 && +row.price === 15 && +row.total === 1500, 'اللتر والسعر والإجمالي محفوظين', row && [row.liters, row.price, row.total]);
ok(row && +row.odometer === 1000 && row.station === 'محطة أ', 'والعداد والمحطة', row && [row.odometer, row.station]);
ok(D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='fuel_fill_add' AND code=?").get(r.code).n === 1, 'والتعبئة مسجّلة في التدقيق');
let bad = null; try { F.addFill(ctx, u, party, 'supplier', c, { truck: 'E1', liters: 100, price: 15, total: 1600 }); } catch (e) { bad = e; }
ok(bad && bad.status === 400 && /الإجمالي/.test(bad.message), 'إجمالي مش مطابق = مرفوض ٤٠٠', bad && bad.message);
let zero = null; try { F.addFill(ctx, u, party, 'supplier', c, { truck: 'E1', liters: 0, price: 15, total: 15 }); } catch (e) { zero = e; }
ok(zero && zero.status === 400, 'لتر صفر = مرفوض', zero && zero.message);
let odo = null; try { F.addFill(ctx, u, party, 'supplier', c, { truck: 'E1', liters: 10, price: 15, total: 150, odometer: 900 }); } catch (e) { odo = e; }
ok(odo && odo.status === 400 && /العداد/.test(odo.message), 'عداد أقل من آخر قراءة = مرفوض', odo && odo.message);
let nf = null; try { F.addFill(ctx, u, party, 'supplier', c, { truck: 'OTHER', liters: 10, price: 15, total: 150 }); } catch (e) { nf = e; }
ok(nf && nf.status === 404, 'عربية مش تابعة للطرف = ٤٠٤', nf && nf.message);
done();
