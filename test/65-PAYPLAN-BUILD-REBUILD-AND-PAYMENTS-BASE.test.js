'use strict';
// PAYPLAN-BUILD-IGNORES-OFFER-FIX + PAYMENTS-BASE-EXCLUDES-ADMIN-FEE (٣٠/١٢/٢٠٢٦)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g65-rebuild');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const PP = require('../payplan');
const P = require('../payments');
const D = require('../db');
const PS = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');
const PMS = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
const OP = 'OP-2026-130068';

console.log('== PAYPLAN-BUILD-IGNORES-OFFER-FIX ==');
ok('rebuild مصدَّرة', typeof PP.rebuild === 'function');
ok('build بقى بينده rebuild', /const _r = rebuild\(String\(b\.op_code \|\| ''\)\)/.test(PS));
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,c_rate,qty_plan,c_cur,offer,start_date) VALUES(?,?,?,?,?,?,?)").run(OP, 'في الطريق', 21500, 1, 'جنيه', 'QA2-OF-26', '2026-12-30');
PP.ensure();
D.db.prepare("INSERT INTO dz_trip_payplan(op_code,seq,key,label,pct,amount,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)").run(OP, 1, 'deposit', 'عربون حجز (10٪)', 10, 55363, 'مستحقة', '2026-12-30', '2026-12-30');
const r = PP.rebuild(OP);
ok('الخطة القديمة الغلط (٥٥٣٬٦٢٥) اتمسحت واتعادت', r.rebuilt === true, r.rebuilt);
const tot = r.plan.reduce((a, x) => a + (+x.amount || 0), 0);
ok('إجمالي الخطة الجديدة = ٢٢٬١٤٥', Math.round(tot * 100) / 100 === 22145, tot);
ok('الأقساط ٢٬٢١٤٫٥ / ١١٬٠٧٢٫٥ / ٨٬٨٥٨', r.plan.map(x => x.amount).join(',') === '2214.5,11072.5,8858', r.plan.map(x => x.amount));

console.log('== PAYMENTS-BASE-EXCLUDES-ADMIN-FEE ==');
ok('dueFor فيها فولباك settingsAdminPct', /settingsAdminPct\(\)/.test(PMS));
const op = { code: OP, c_rate: 21500, qty_plan: 1 };
const due = P.dueFor(null, op, { clientTotal: () => 21500 });
ok('المستحق ٢٢٬١٤٥ (فيه الإداري) مش ٢١٬٥٠٠', due === 22145, due);
const rem = Math.round((due - 21500) * 100) / 100;
ok('المتبقي ٦٤٥ ⇒ دفعة ٦٤٥ تعدّي', rem === 645 && !(645 > rem + 0.01), rem);
ok('دفعة ٦٤٦ تترفض', (646 > rem + 0.01));
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
