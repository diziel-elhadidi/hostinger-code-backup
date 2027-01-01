'use strict';
// PAYMENTS-BASE-EXCLUDES-ADMIN-FEE (مسار البوليصة) + PAYPLAN-REBUILD-BLOCKED-BY-PAID-ROWS (٣٠/١٢/٢٠٢٦)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g67-bolpay');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const PMS = fs.readFileSync(path.join(__dirname, '..', 'payments.js'), 'utf8');
const PS = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');
const PP = require('../payplan');
const D = require('../db');
const OP = 'OP-2026-130068';

console.log('== PAYMENTS على البوليصة ==');
ok('فرع البوليصة بياخد مستحق النقلة كسقف', /_dueV = r2\(_td\)/.test(PMS) && /dueFor\(null, _op, require\('\.\/compute'\)\)/.test(PMS));
ok('البند معلَّم', /PAYMENTS-BASE-EXCLUDES-ADMIN-FEE/.test(PMS));

console.log('== rebuild مع دفعات مسجلة ==');
ok('rebuild بتحافظ على المدفوع', /kept_paid: touched\.length/.test(PS));
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,c_rate,qty_plan,c_cur,offer,start_date) VALUES(?,?,?,?,?,?,?)").run(OP, 'في الطريق', 21500, 1, 'جنيه', 'QA2-OF-26', '2026-12-30');
PP.ensure();
const ins = D.db.prepare("INSERT INTO dz_trip_payplan(op_code,seq,key,label,pct,amount,status,paid_amount,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)");
ins.run(OP, 1, 'deposit', 'عربون حجز (10٪)', 10, 2214.5, 'مدفوعة', 2214.5, '2026-12-30', '2026-12-30');
ins.run(OP, 2, 'on_arrival', 'عند وصول العربية (50٪)', 50, 276813, 'مستحقة', null, '2026-12-30', '2026-12-30');
const r = PP.rebuild(OP);
ok('إعادة البناء نجحت رغم وجود دفعة مدفوعة', r.rebuilt === true, r.rebuilt);
ok('العربون المدفوع فضل زي ما هو', r.plan.filter(x => x.key === 'deposit').length === 1 && +r.plan.find(x => x.key === 'deposit').amount === 2214.5);
const tot = r.plan.reduce((a, x) => a + (+x.amount || 0), 0);
// M-436 (١ يناير ٢٠٢٧): الإداري ٣٪ جوّه سعر العميل، فمجموع الخطة = c_rate نفسه (٢١٬٥٠٠) مش × ١٫٠٣.
//   كان ٢٢٬١٤٥ = ٢١٬٥٠٠ × ١٫٠٣ — سلوك اتشال بقرار محمد إن احنا ناخد نسبتنا على المدفوع.
ok('مجموع الخطة = ٢١٬٥٠٠ (المدفوع + المتبقي، من غير زيادة إداري)', Math.round(tot * 100) / 100 === 21500, tot);
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
