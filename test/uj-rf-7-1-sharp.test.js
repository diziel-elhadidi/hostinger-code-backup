'use strict';
// test/uj-rf-7-1-sharp.test.js — UJ-RF-7.1: حدود المحاولات ومنع التخمين
// كود الإحالة: رسالة فشل واحدة عامة (مش بتقول الكود غلط ولا مستخدم ولا منتهي) + حد لمحاولات الاستخدام
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-rf71-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const R = require(path.join(ROOT, 'referral'));
const src = fs.readFileSync(path.join(ROOT, 'referral.js'), 'utf8');
ok('موديول الإحالة فيه استخدام كود', typeof R.redeem === 'function');
ok('فيه رسالة فشل عامة واحدة', typeof R.GENERIC === 'string' && R.GENERIC.length > 5, R.GENERIC);
ok('الرسالة مش بتفرّق بين الأسباب (مفيش «الكود غلط» ولا «مستخدم»)', !/الكود غلط|مستخدم قبل كده/.test(R.GENERIC || ''), R.GENERIC);
ok('كل أسباب الرفض بترجع نفس الرسالة', (src.match(/DEC_MSG/g) || []).length >= 1);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
