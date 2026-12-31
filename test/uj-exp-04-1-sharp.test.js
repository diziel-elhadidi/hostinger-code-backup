'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// uj-exp-04-1-sharp.test.js — UJ-EXP-04-1 «المصروف التلقائي على العربية»: كل تعبئة بتعمل مصروف «وقود» على العربية
// بنفس المبلغ ومربوط بكود التعبئة، ولو المصروف ما اتسجلش التعبئة بتتحفظ ومعاها تنبيه (مش بتضيع).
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
// ٣١/١٢/٢٠٢٦ (تصليح تيست): FUEL-WALLET-INSUFFICIENT-GUARD (٢٧ ديسمبر) بيمنع أي تعبئة أكبر من رصيد المحفظة،
// والتيست ده اتكتب قبله وكان بيفترض رصيد مفتوح. البند عن المصروف التلقائي مش عن المحفظة، فبنشحن المحفظة هنا.
D.db.prepare('UPDATE fuel_wallets SET balance=?').run(100000);
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const T1 = { code: 'X1', head_plate: 'ص ر ١', supplier: 'SUP1', expense_cap: 0 };
const c = { R: { trucks: [T1], operations: [] }, maps: { trk: new Map([['X1', T1]]) } };
let prepared = [];
const okCtx = { bad: (m) => { const e = new Error(m); e.status = 400; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; }, prepare: (t, row) => { prepared.push(row); return { out: row }; } };
const u = { id: 1, username: 'سواق', name: 'سواق' }, party = { code: 'SUP1' };
const r = F.addFill(okCtx, u, party, 'supplier', c, { truck: 'X1', liters: 100, price: 15, total: 1500 });
ok(prepared.length === 1 && prepared[0].category === 'وقود', 'التعبئة بتعمل مصروف تصنيفه «وقود»', prepared[0] && prepared[0].category);
ok(prepared[0].amount === 1500 && prepared[0].truck === 'X1', 'بنفس المبلغ وعلى نفس العربية', prepared[0] && [prepared[0].amount, prepared[0].truck]);
ok(/وقود/.test(prepared[0].details || ''), 'وتفاصيله فيها وقود واللترات', prepared[0] && prepared[0].details);
const fill = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(r.code);
ok(fill && fill.expense_code && String(fill.expense_code).length > 0, 'والتعبئة مربوطة بكود المصروف', fill && fill.expense_code);
const exp = D.db.prepare('SELECT * FROM expenses WHERE code=?').get(fill.expense_code);
ok(exp && +exp.amount === 1500 && exp.truck === 'X1', 'والمصروف نفسه متسجل بالمبلغ والعربية', exp && [exp.amount, exp.truck]);
const badCtx = { bad: okCtx.bad, nf: okCtx.nf, prepare: () => { throw new Error('العربية قيد المراجعة'); } };
const r2 = F.addFill(badCtx, u, party, 'supplier', c, { truck: 'X1', liters: 20, price: 15, total: 300, odometer: 2000 });
const fill2 = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(r2.code);
ok(fill2 && !fill2.expense_code, 'لما المصروف يتأجل: التعبئة بتتحفظ من غير كود مصروف', fill2 && fill2.expense_code);
ok(/مصروف مؤجل/.test(String(fill2.match_state || '')), 'وبتتحفظ بحالة «مصروف مؤجل»', fill2 && fill2.match_state);
ok(D.db.prepare("SELECT COUNT(*) n FROM fuel_alerts WHERE truck='X1' AND type='مصروف وقود مؤجل'").get().n >= 1, 'وبيتفتح تنبيه بالمصروف المؤجل');
// فحص الحارس نفسه (FUEL-WALLET-INSUFFICIENT-GUARD): رصيد صفر ⇒ التعبئة مرفوضة ومفيش صف بيتسجل
D.db.prepare('UPDATE fuel_wallets SET balance=0').run();
const _before = D.db.prepare('SELECT COUNT(*) n FROM fuel_fills').get().n;
let _rej = null; try { F.addFill(okCtx, u, party, 'supplier', c, { truck: 'X1', liters: 10, price: 15, total: 150, odometer: 3000 }); } catch (e) { _rej = e; }
ok(_rej && /رصيد المحفظة/.test(String(_rej.message || '')), 'رصيد صفر ⇒ التعبئة مرفوضة برسالة الرصيد', _rej && _rej.message);
ok(D.db.prepare('SELECT COUNT(*) n FROM fuel_fills').get().n === _before, 'ومفيش صف تعبئة اتسجل');
done();
