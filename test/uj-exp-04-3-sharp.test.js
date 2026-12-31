'use strict';
// uj-exp-04-3-sharp.test.js — UJ-EXP-04-3 «سقف مصروف العربية»: لما تعبئة تعدّي السقف الشهري للعربية، المصروف بيتسجل
// بس بيتكتب في تفاصيله إنه تعدّى السقف والمتبقي كام — التعبئة ما بتترفضش والتحذير بيوصل.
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
// FUEL-WALLET-SEED (٣١ ديسمبر ٢٠٢٦): بوابة «مفيش صرف أكبر من رصيد المحفظة» اتضافت ٢٧/١٢ بعد ما
// التيستات دي اتكتبت، فبقت ترمي «رصيد المحفظة مش كفاية». بنشحن الرصيد في التحضير (مش بنلمس البوابة).
try { D.db.prepare("UPDATE fuel_wallets SET balance=50000, total_topup=50000").run(); if (!D.db.prepare('SELECT 1 FROM fuel_wallets').get()) D.db.prepare("INSERT INTO fuel_wallets(code,balance,balance_at,total_topup,total_spend,alert_min,price) VALUES('W1',50000,datetime('now'),50000,0,0,15)").run(); } catch (e) { }
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const T1 = { code: 'C1', head_plate: 'س ق ١', supplier: 'SUP1', expense_cap: 1000 };
const c = { R: { trucks: [T1], operations: [] }, maps: { trk: new Map([['C1', T1]]) } };
let prepared = [];
const ctx = { bad: (m) => { const e = new Error(m); e.status = 400; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; }, prepare: (t, row) => { prepared.push(row); return { out: row }; } };
const u = { id: 1, username: 'سواق', name: 'سواق' }, party = { code: 'SUP1' };
const month = new Date().toISOString().slice(0, 7);
D.db.prepare("INSERT INTO expenses (code, date, category, amount, truck, status) VALUES ('OLD-1', ?, 'وقود', 800, 'C1', 'معتمد')").run(month + '-01');
const r = F.addFill(ctx, u, party, 'supplier', c, { truck: 'C1', liters: 20, price: 15, total: 300, odometer: 100 });
ok(!!r.code, 'التعبئة اللي تعدّي السقف بتتسجل برضه', r);
const row = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(r.code);
ok(!!row, 'والصف موجود في fuel_fills');
ok(prepared.length === 1 && /تجاوز سقف العربية/.test(prepared[0].details || ''), 'والمصروف تفاصيله بتقول إنه تعدّى السقف', prepared[0] && prepared[0].details);
ok(prepared[0].details.includes('1000'), 'وبيوضح السقف (١٠٠٠)', prepared[0].details);
// تعبئة تحت السقف ما بتاخدش تحذير
prepared = [];
F.addFill(ctx, u, party, 'supplier', c, { truck: 'C1', liters: 5, price: 15, total: 75, odometer: 200 });
ok(prepared.length === 1 && !/تجاوز سقف/.test(prepared[0].details || ''), 'التعبئة اللي في السقف ما بتاخدش تحذير', prepared[0] && prepared[0].details);
done();
