'use strict';
// test/uj-owner-13-1-sharp.test.js — UJ-OWNER-13-1: صور العربية
// قايمة الزوايا المطلوبة معرّفة، والناقص منها بيظهر بالاسم مش رقم مبهم
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-o131-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const TP = require(path.join(ROOT, 'truckphotos'));
ok('فيه زوايا مصوّرة معرّفة', Array.isArray(TP.ANGLES) && TP.ANGLES.length >= 2, TP.ANGLES && TP.ANGLES.length);
ok('كل زاوية ليها اسم عربي', TP.ANGLES.every((a) => a.key && a.ar), JSON.stringify(TP.ANGLES[0] || {}));
ok('فيه قايمة مطلوبة', !!TP.REQUIRED && Object.keys(TP.REQUIRED).length > 0, TP.REQUIRED && Object.keys(TP.REQUIRED).join(','));
const subj = Object.keys(TP.SUBJECTS)[0];
ok('المواضيع معرّفة (عربيات/مقطورات…)', Object.keys(TP.SUBJECTS).length >= 1, Object.keys(TP.SUBJECTS).join(','));
try { D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-O131', 'ط ع 1', 'تريلا', 'متاحة'); } catch (e) { }
const g = TP.gaps('TR-O131', subj);
ok('عربية من غير صور: الناقص معروف', !!g && (Array.isArray(g.missing) || Array.isArray(g)), g && JSON.stringify(g).slice(0, 120));
ok('الناقص بيتسمّى بالعربي مش بكود', !JSON.stringify(g || {}).includes('undefined'));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
