'use strict';
// test/uj-i18n-7-sharp.test.js — UJ-I18N-7: نسخة إنجليزية للمستند
// المستندات (بوليصة/فاتورة/كشف) ليها نسخة إنجليزية: ترويسة إنجليزية واتجاه ltr ومفيش نص عربي في المتن
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-i18n7-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const S = require(path.join(ROOT, 'docsen'));
ok('موديول النسخة الإنجليزية موجود', !!S && typeof S.route === 'function');
ok('فيه باني مستندات (build)', typeof S.build === 'function');
ok('فيه بوليصة إنجليزية', typeof S.waybill === 'function');
ok('فيه فاتورة إنجليزية', typeof S.invoice === 'function');
ok('فيه كشف حساب إنجليزي', typeof S.statement === 'function');
ok('قاموس التسميات الإنجليزية موجود', !!S.L && typeof S.L === 'object', S.L && Object.keys(S.L).slice(0, 5).join(','));
const L = S.L || {};
ok('التسميات إنجليزية مش عربي', ['trip', 'client', 'truck'].every((k) => L[k] && /^[\x20-\x7E]+$/.test(String(L[k]))), JSON.stringify({ trip: L.trip, client: L.client, truck: L.truck }));
const src = fs.readFileSync(path.join(ROOT, 'docsen.js'), 'utf8');
ok('الاتجاه ltr للمستند الإنجليزي', /ltr/.test(src));
ok('بيستخدم الشروط الإنجليزية من الإعدادات', /waybill_terms_en|terms_en/.test(src));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
