'use strict';
// uj-proj-01-2-sharp.test.js — UJ-PROJ-01-2 «مكان المشروع»
// المشروع له مكان مكتوب (place) وربط اختياري بمكان من قايمة الأماكن (place_id) من غير ما يظهر في الفورم.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const M = require(path.join(ROOT, 'meta'));
const P = M.entities.projects;
const f = (n) => (P && P.fields ? P.fields.find((x) => x.k === n) : null);
const place = f('place'), pid = f('place_id');
ok(!!place, 'المشروع له حقل «مكان المشروع»', !!place);
ok(!!place && !place.noform, 'المكان بيتكتب في فورم المشروع', place && place.noform);
ok(!!place && /مكان|مدينة/.test(String(place.l || '')), 'الحقل معنون كمكان المشروع', place && place.l);
ok(!!pid, 'فيه ربط اختياري بالمكان من قايمة الأماكن (place_id)', !!pid);
ok(!!pid && pid.noform === true && pid.hidden === true, 'place_id مخفي ومش في الفورم (بيتحدد برمجيًا)', pid && { noform: pid.noform, hidden: pid.hidden });
ok(!!place && !place.ref, 'المكان نص حر مش مرجع إجباري', place && place.ref);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
