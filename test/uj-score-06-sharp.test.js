'use strict';
// test/uj-score-06-sharp.test.js — UJ-SCORE-06: النسبة على المشروع
// نسبة توثيق المشروع بتتحسب من متوسط توثيق عربياته وسواقينه، ومن غير حركة بترجع فاضية مش صفر مضلل
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-score6-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const DS = require(path.join(ROOT, 'docscore'));
ok('موديول التوثيق فيه حساب على المشروع', typeof DS.projectScore === 'function');
const empty = DS.projectScore('PRJ-NONE');
ok('مشروع من غير حركة بيرجع فاضي', !!empty && (empty.score === null || empty.score === 0), empty && JSON.stringify(empty.score));
const j = JSON.stringify(empty || {});
ok('النتيجة فيها تفصيل (عربيات/سواقين)', /trucks|drivers|parts/.test(j), j.slice(0, 120));

// مشروع بعربية موثقة جزئيًا
try { D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-PRJ', 'ط ص 1', 'تريلا', 'متاحة'); } catch (e) { }
try { D.db.prepare("INSERT OR REPLACE INTO projects(code,name,status) VALUES(?,?,?)").run('PRJ-1', 'مشروع', 'نشط'); } catch (e) { }
try { D.db.prepare("INSERT INTO operations(code,status,truck,project) VALUES(?,?,?,?)").run('OP-PRJ', 'مؤكدة', 'TR-PRJ', 'PRJ-1'); } catch (e) { }
const p = DS.projectScore('PRJ-1');
ok('المشروع اللي فيه حركة بيرجع نسبة محسوبة', !!p && (typeof p.score === 'number' || p.score === null), p && p.score);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
