'use strict';
// uj-score-04-sharp.test.js — UJ-SCORE-04 «المستندات الاختيارية اللي بتزود النسبة»: الإجباري لوحده ما بيوصلش ١٠٠،
// والاختياري (جهاز التتبع · رخصة المقطورة) بيزوّد النسبة فوق الإجباري.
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
const D = require(path.join(ROOT, 'db'));




const S = require(path.join(ROOT, 'docscore'));
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const reqs = S.cfg().requirements.trucks;
const reqW = reqs.filter((r) => r.req).reduce((a, r) => a + (+r.w || 0), 0);
const optW = reqs.filter((r) => !r.req).reduce((a, r) => a + (+r.w || 0), 0);
ok(reqW === 80 && optW === 20, 'أوزان العربية: إجباري ٨٠ واختياري ٢٠', [reqW, optW]);
ok(reqW < 100, 'الإجباري لوحده ما بيوصلش ١٠٠');
const fut = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
D.db.prepare("INSERT INTO trucks (code, head_plate, insurance_exp, head_exp) VALUES ('S4-NOGPS',?,?,?)").run('ن ج ب ١', fut, fut);
D.db.prepare("INSERT INTO trucks (code, head_plate, insurance_exp, head_exp, gps_no) VALUES ('S4-GPS',?,?,?, 'G-4')").run('ج ب س ١', fut, fut);
const a = S.compute('trucks', 'S4-NOGPS'), b = S.compute('trucks', 'S4-GPS');
ok(a && b, 'الاتنين بيتحسبوا', [!!a, !!b]);
ok(b.optional_done === 1 && b.optional_total === 2, 'الاختياري: واحد متسجل من اتنين', [b.optional_done, b.optional_total]);
ok(b.score === a.score + 10, 'جهاز التتبع زوّد النسبة ١٠٪ بالظبط', [a.score, b.score]);
ok(b.optional_max === 20, 'أقصى وزن للاختياري ٢٠', b.optional_max);
ok(a.score < 100 && b.score < 100, 'ولا واحد منهم وصل ١٠٠ (لسه ناقص إجباري)', [a.score, b.score]);
done();
