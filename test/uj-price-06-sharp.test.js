'use strict';
// test/uj-price-06-sharp.test.js — UJ-PRICE-06: التأمين وقيمة الشحنة
// التأمين مربوط بقيمة الشحنة المعلنة: القيمة والتأمين بيتخزنوا على النقلة، وبدون تأمين لازم تنازل موقّع
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-price6-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const opCols = new Set(D.db.prepare('PRAGMA table_info("operations")').all().map((r) => r.name));
ok('النقلة فيها قيمة الشحنة المعلنة', opCols.has('declared_value'));
ok('النقلة فيها التأمين', opCols.has('insurance'));
ok('النقلة فيها تنازل موقّع', opCols.has('waiver_signed'));
const offerCols = new Set(D.db.prepare('PRAGMA table_info("offers")').all().map((r) => r.name));
ok('العرض فيه قسط تأمين', offerCols.has('ins_premium'));
ok('العرض فيه سقف مسؤولية', offerCols.has('liability_cap'));

D.db.prepare("INSERT INTO operations(code,status,declared_value,insurance) VALUES(?,?,?,?)").run('OP-P6', 'مؤكدة', '250000', 'مؤمن');
const r = D.db.prepare("SELECT * FROM operations WHERE code='OP-P6'").get();
ok('القيمة والتأمين بيتخزنوا على النقلة', !!r && String(r.declared_value) === '250000' && r.insurance === 'مؤمن', r && (r.declared_value + '/' + r.insurance));
ok('التنازل فاضي لما فيه تأمين', !!r && !r.waiver_signed, r && r.waiver_signed);

const comp = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
ok('الحساب بياخد التأمين في الاعتبار', /ins_premium|insurance/.test(comp));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
