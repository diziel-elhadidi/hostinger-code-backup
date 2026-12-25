'use strict';
// test/uj-tr-04-sharp.test.js — UJ-TR-04: إشعار الإغلاق
// لما النقلة تتقفل ماليًا: الطرف بياخد نص مخصص للإغلاق من غير أرقام، والفريق بياخد نصه الداخلي
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-tr04-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const src = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
ok('مرحلة «مقفلة مالياً» ليها نص', /'مقفلة مالياً'\s*:/.test(src));
ok('نص الإقفال الداخلي محجوز للفريق', /STAGE_STAFF_ONLY\s*=\s*\[[^\]]*'مقفلة مالياً'/.test(src));
ok('للعميل نص إغلاق مخصص', /رحلتك اتقفلت/.test(src) && /Your trip is closed/.test(src));
ok('نص الإغلاق للعميل من غير أرقام مالية', !/رحلتك اتقفلت[\s\S]{0,200}(جنيه|EGP|\d{3,})/.test(src));
ok('الإشعار بيتبعت بالنوع (type) عشان التفضيلات تشتغل', /type:\s*'trip'/.test(src));

const N = require(path.join(ROOT, 'notify'));
ok('موديول الإشعارات فيه مسار المراحل', typeof N.tripStage === 'function');
ok('موديول الإشعارات بيعرف أنواع الأحداث', !!N.EVENTS && typeof N.EVENTS === 'object');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
