'use strict';
// ============================================================================
// test/money-fail-loud.test.js — فشل الفلتر/النسبة مايبقاش صمت
//   node test/money-fail-loud.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-failloud-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}

const D = require(path.join(ROOT, 'db'));
const J = require(path.join(ROOT, 'journal'));
D.setSetting('install_ledger_mode', 'on_pay');

// في بيئة التيست isTestEnv() بيرجع true فالدالة بتخرج بدري — بنحاكي بيئة الإنتاج
const origHas = D.hasTestCol, origEnv = D.isTestEnv, origOn = D.testFilterOn;
D.isTestEnv = () => false; D.testFilterOn = () => true;
D.hasTestCol = () => { throw new Error('schema read failed'); };
let err = null;
try { J.build({}); } catch (e) { err = e; }
D.hasTestCol = origHas; D.isTestEnv = origEnv; D.testFilterOn = origOn;
ok(!!err, 'فشل فلتر التيست بيرمي (مش تقرير بصفوف تيست)', err && err.message);
ok(!!err && err.code === 'JOURNAL_TESTFILTER_FAILED', 'الكود واضح: JOURNAL_TESTFILTER_FAILED', err && err.code);

// جداول الأقساط بتتعمل من موديول تاني — في قاعدة فاضية بنعملها هنا بالشكل اللي journal بيقراه
D.db.exec('CREATE TABLE IF NOT EXISTS debt_plans(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, party TEXT, total REAL, currency TEXT, start_date TEXT, contract_at TEXT, contract_ref TEXT, status TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS debt_installments(id INTEGER PRIMARY KEY AUTOINCREMENT, plan TEXT, seq INTEGER, due_date TEXT, amount REAL, paid_amount REAL, paid_at TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS debt_invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, contract_ref TEXT, plan TEXT, party TEXT, kind TEXT, total REAL, currency TEXT, issued_at TEXT, reason TEXT, status TEXT)');
let err2 = null;
try { J.build({}); } catch (e) { err2 = e; }
ok(!err2, 'ولما الفلتر شغال، build مابيرميش', err2 && err2.message);

const inv = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
ok(!/catch \(e\) \{ return null; \}/.test(inv.split('_rv')[1] || ''), 'invoices مابيحوّلش فشل tripsplit لـnull');
ok(/TRIP_SPLIT_UNAVAILABLE/.test(inv), 'وفيه خطأ صريح لما النقلة عليها نسبة خاصة');
ok(/invoice_trip_split_unavailable/.test(inv), 'ولما مفيش نسبة خاصة، الفشل بيتسجل في الأثر');

console.log(fail ? ('\nFAILED — ' + pass + '/' + (pass + fail)) : ('\nALL OK — ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
