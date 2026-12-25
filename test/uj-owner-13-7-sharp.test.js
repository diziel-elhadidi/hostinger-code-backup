'use strict';
// test/uj-owner-13-7-sharp.test.js — UJ-OWNER-13-7: الربط بملف العربية والظهور في النقلة
// الصورة بتتخزن مربوطة بكود العربية والزاوية، وبتظهر في قايمة صور العربية — والأحدث بتحل محل القديمة
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-o137-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const TP = require(path.join(ROOT, 'truckphotos'));
try { D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-O137', 'ط ع 7', 'تريلا', 'متاحة'); } catch (e) { }
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const angle = TP.ANGLES[0].key;
const r = TP.add({ truck: 'TR-O137', subject: 'trucks', angle, attachment_id: null, by: 'ops1', bad, nf });
ok('الصورة اتسجلت مربوطة بكود العربية', !!r && r.truck === 'TR-O137' && r.subject === 'trucks', r && JSON.stringify(r));
ok('الزاوية مسمّاة بالعربي', !!r && typeof r.angle_label === 'string' && r.angle_label.length > 0, r && r.angle_label);
const l = TP.list('TR-O137', 'trucks');
ok('الصورة ببتدي في قايمة صور العربية', Array.isArray(l) && l.length >= 1, l && l.length);
const before = TP.list('TR-O137', 'trucks').length;
TP.add({ truck: 'TR-O137', subject: 'trucks', angle, attachment_id: null, note: 'نسخة أحدث', by: 'ops1', bad, nf });
ok('نفس الزاوية مابتتكررش (الأحدث بتحل محل القديمة)', TP.list('TR-O137', 'trucks').length === before, TP.list('TR-O137', 'trucks').length);
let threw = null; try { TP.add({ truck: 'TR-NOPE', subject: 'trucks', angle, bad, nf }); } catch (e) { threw = e; }
ok('عربية مش موجودة = ٤٠٤', !!threw && threw.status === 404, threw && threw.message);
let badAngle = null; try { TP.add({ truck: 'TR-O137', subject: 'trucks', angle: 'zzz', bad, nf }); } catch (e) { badAngle = e; }
ok('زاوية غير معروفة = ٤٠٠', !!badAngle && badAngle.status === 400, badAngle && badAngle.message);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
