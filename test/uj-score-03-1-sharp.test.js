'use strict';
// uj-score-03-1-sharp.test.js — UJ-SCORE-03-1 «بوابة العربية»: الحد ٧٠٪ — العربية اللي مستنداتها الإجبارية ناقصة عدّادها مقفول،
// واللي مش موجودة أصلًا بترجع «السجل غير موجود»، والدرجة بتحسب من أوزان المستندات.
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
ok(S.cfg().gates.trucks.min === 70, 'حد بوابة العربية ٧٠٪', S.cfg().gates.trucks.min);
const miss = S.gate('trucks', 'NO-SUCH');
ok(miss.ok === false && /غير موجود/.test(miss.why), 'عربية مش موجودة = السجل غير موجود', miss.why);

const fut = new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10);
D.db.prepare("INSERT INTO trucks (code, head_plate, insurance_exp, head_exp, gps_no) VALUES ('T-BARE','ط ب ر ١',NULL,NULL,NULL)").run();
D.db.prepare("INSERT INTO trucks (code, head_plate, insurance_exp, head_exp, gps_no) VALUES ('T-HALF','ط ح ف ٢',?,?, 'G-1')").run(fut, fut);
const bare = S.gate('trucks', 'T-BARE');
ok(bare.ok === false && bare.score === 0, 'عربية من غير مستندات = ٠٪ والعدّاد مقفول', [bare.score, bare.ok]);
ok(bare.min === 70, 'والرد بيقول الحد ٧٠', bare.min);
ok(bare.missing.includes('إثبات الملكية أو التوكيل') && bare.missing.includes('صور العربية'), 'والناقص مسمّى', bare.missing);
const half = S.gate('trucks', 'T-HALF');
ok(half.score > 0 && half.score < 70 && half.ok === false, 'التأمين + الرخصة + التتبع لوحدهم مش كفاية', [half.score, half.ok]);
ok(!half.missing.includes('التأمين') && !half.missing.includes('رخصة العربية'), 'والتأمين والرخصة ما بقوش في الناقص', half.missing);
ok(typeof half.why === 'string' && half.why.length > 10, 'وفيه سبب مكتوب بالعربي', half.why);
done();
