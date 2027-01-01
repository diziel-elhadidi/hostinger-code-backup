'use strict';
// POD-MISSING-TWO-SOURCES (٣٠/١٢/٢٠٢٦): شرط واحد لإثبات التسليم — دالة hasCompletePod تتنادى من ١٣ و١٥ وsettle-ok.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-g66-pod');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const G = require('../gates');
const S = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const GS = fs.readFileSync(path.join(__dirname, '..', 'gates.js'), 'utf8');

ok('POD-MISSING-TWO-SOURCES hasCompletePod مصدَّرة', typeof G.hasCompletePod === 'function');
ok('رسالة واحدة موحّدة', typeof G.POD_MSG === 'string' && G.POD_MSG.indexOf('توقيع المستلم') > -1);
ok('١٣ و١٥ عند المكتب بينادوا نفس الدالة', /\(st === 13 \|\| st === 15\) && !require\('\.\/gates'\)\.hasCompletePod\(o\.code\)/.test(S));
ok('settle-ok بينادي نفس الدالة', /canApproveSettlement\(o, \{ pod: require\('\.\/gates'\)\.hasCompletePod\(o\.code\)/.test(P));
ok('التعريف في مكان واحد بس', (GS.match(/function hasCompletePod/g) || []).length === 1);
ok('نقلة من غير أي إثبات ⇒ false', G.hasCompletePod('OP-NONE-666') === false);
ok('نقلة فاضية ⇒ false', G.hasCompletePod('') === false);
const AP = G.canApproveSettlement({ code: 'OP-2026-130068', status: 'تم التسليم', qty: 1, weight_kg: 1000 }, { pod: false, qty: 1, weight: 1000 });
ok('settle-ok من غير POD ⇒ POD_MISSING', AP.ok === false && AP.code === 'POD_MISSING', AP.code);
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
