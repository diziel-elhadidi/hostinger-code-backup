'use strict';
// test/uj-gv-1-sharp.test.js — UJ-GV-1: اجتماعات الشركاء وقراراتها
// الاجتماع ما يتعتمدش من غير قرارات مكتوبة ومن غير نصاب، والمحضر المعتمد بيتقفل للتعديل
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-gv1-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'partners'));
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const tryRow = (out, full, existing) => { try { P.checkRow('partner_meetings', out, full, existing, bad); return null; } catch (e) { return e.message; } };

ok('موديول الشركاء فيه فحص صفوف الاجتماعات', typeof P.checkRow === 'function');
const base = { code: 'MT-1', date: '2026-12-01', title: 'اجتماع', status: 'معتمد', decisions: '', quorum_ok: 'لا' };
const noDec = tryRow({}, Object.assign({}, base), null);
ok('الاجتماع ما يتعتمدش من غير قرارات مكتوبة', !!noDec && /قرارات/.test(noDec), noDec);
const noQuorum = tryRow({}, Object.assign({}, base, { decisions: 'قرار: اعتماد الموازنة' }), null);
ok('الاجتماع ما يتعتمدش والنصاب مش مكتمل', !!noQuorum && /نصاب/.test(noQuorum), noQuorum);
const good = tryRow({}, Object.assign({}, base, { decisions: 'قرار: اعتماد الموازنة', quorum_ok: 'نعم' }), null);
ok('اجتماع بقرارات ونصاب بيعدّي', good === null, good);
const locked = tryRow({}, Object.assign({}, base, { decisions: 'تعديل', quorum_ok: 'نعم' }), { code: 'MT-1', status: 'معتمد' });
ok('المحضر المعتمد مقفول للتعديل', !!locked && /معتمد/.test(locked), locked);
const appendix = !!locked && /ملحق/.test(locked);
ok('الرسالة بتقول إن التصحيح بملحق اجتماع جديد', appendix, locked);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
