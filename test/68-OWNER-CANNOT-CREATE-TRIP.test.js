'use strict';
// OWNER-CANNOT-CREATE-TRIP (٣٠/١٢/٢٠٢٦): المالك ينشئ نقلة على عربيته هو بس، ومن غير حقول فلوس.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g68-ownertrip');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const LK = require('../linking');
const D = require('../db');

console.log('== OWNER-CANNOT-CREATE-TRIP ==');
ok('البند معلَّم', /OWNER-CANNOT-CREATE-TRIP/.test(P));
ok('الراوت: POST /api/portal/ops (بدون كود)', /if \(p\[1\] === 'ops' && !p\[2\] && method === 'POST'\)/.test(P));
ok('حساب المالك بس', /if \(xo3\.kind !== 'owner'\) throw forbid/.test(P));
ok('فحص ملكية العربية', /require\('\.\/linking'\)\.ownsTruck\(truck3, xo3\.p\.code\)/.test(P));
ok('مفيش حقول فلوس في الإنشاء', !/row3[\s\S]{0,400}(c_rate|s_rate|client_price|supplier_price)/.test(P));
ok('بيتسجل في التدقيق', /owner_create_trip/.test(P));

// سلوك الملكية على الداتا
D.insert('trucks', { code: 'QA2-TRK-01', owner1: 'QA2-OWN', head_plate: 'TEST-1' }, 'test');
D.insert('trucks', { code: 'QA2-TRK-99', owner1: 'OTHER-OWN', head_plate: 'TEST-9' }, 'test');
ok('عربيته ⇒ مسموح', LK.ownsTruck('QA2-TRK-01', 'QA2-OWN') === true);
ok('عربية حد تاني ⇒ ممنوع', LK.ownsTruck('QA2-TRK-99', 'QA2-OWN') === false);
ok('عربية مش موجودة ⇒ ممنوع', LK.ownsTruck('NOPE-999', 'QA2-OWN') === false);
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
