'use strict';
// test/uj-exp-05-sharp.test.js — UJ-EXP-05: بترو اب كمزود خدمة
// التعبئة بتربط بمزود الخدمة: مرجع بترو اب + مصدرها + حالة المطابقة + علامة «بره الشبكة»
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-exp05-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const F = require(path.join(ROOT, 'fuel'));
F.ensureTables();
const cols = new Set(D.db.prepare('PRAGMA table_info("fuel_fills")').all().map((r) => r.name));
ok('عمود مرجع بترو اب موجود', cols.has('petro_ref'));
ok('عمود المصدر موجود', cols.has('source'));
ok('عمود حالة المطابقة موجود', cols.has('match_state'));
ok('عمود «بره الشبكة» موجود', cols.has('off_network'));
ok('عمود المحطة موجود', cols.has('station'));

D.db.prepare("INSERT INTO fuel_fills(code,date,truck,liters,price,total,source) VALUES(?,?,?,?,?,?,?)").run('EXP5-1', '2026-12-01', 'TR-1', 100, 15, 1500, 'يدوي');
const r = D.db.prepare("SELECT * FROM fuel_fills WHERE code='EXP5-1'").get();
ok('التعبئة اليدوية مصدرها «يدوي»', r && r.source === 'يدوي', r && r.source);
ok('الافتراضي مش بره الشبكة', r && Number(r.off_network) === 0, r && r.off_network);
D.db.prepare("UPDATE fuel_fills SET petro_ref=?, station=?, match_state=? WHERE code=?").run('PA-778812', 'محطة بترو اب', 'متطابق', 'EXP5-1');
const r2 = D.db.prepare("SELECT * FROM fuel_fills WHERE code='EXP5-1'").get();
ok('مرجع المزود والمطابقة بيتخزنوا', r2 && r2.petro_ref === 'PA-778812' && r2.match_state === 'متطابق', r2 && (r2.petro_ref + '/' + r2.match_state));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
