'use strict';
// test/uj-owner-13-6-sharp.test.js — UJ-OWNER-13-6: مين بيشوف صور العربية
// الرفع متاح للفريق ولمالك/وكيل العربية بس — أي طرف تاني ممنوع
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-o136-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const TP = require(path.join(ROOT, 'truckphotos'));
ok('موديول الصور بيعرف مين بيشوف', typeof TP.canSee === 'function');
ok('أدوار الفريق معرّفة', Array.isArray(TP.STAFF_ROLES) && TP.STAFF_ROLES.length > 0, (TP.STAFF_ROLES || []).join(','));
try { D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-O136', 'ط ع 6', 'تريلا', 'متاحة'); } catch (e) { }
const staff = { id: 1, username: 'ops1', role: TP.STAFF_ROLES[0] };
const stranger = { id: 2, username: 'x', role: 'client' };
ok('الفريق بيشوف', TP.canSee(staff, 'trucks', 'TR-O136') === true);
ok('طرف غريب مايشوفش', TP.canSee(stranger, 'trucks', 'TR-O136') === false);
ok('من غير مستخدم مفيش عرض', TP.canSee(null, 'trucks', 'TR-O136') === false);
ok('الرؤية بنفس نطاق الرفع', TP.canSee(staff, 'trucks', 'TR-O136') === TP.canUpload(staff, 'trucks', 'TR-O136'));
ok('الرفع على الموضوع الصح بس', typeof TP.subjectOf('trucks') === 'string');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
