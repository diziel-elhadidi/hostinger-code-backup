'use strict';
// uj-score-03-2-sharp.test.js — UJ-SCORE-03-2 «بوابة السواق»: الحد ٦٠٪ — السواق اللي مستنداته الإجبارية ناقصة عدّاده مقفول،
// والرقم القومي والرخصة لوحدهم مش كفاية، والناقص بيتسمّى في الرد.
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
ok(S.cfg().gates.drivers.min === 60, 'حد بوابة السواق ٦٠٪', S.cfg().gates.drivers.min);
ok(S.cfg().gates.trucks.min === 70, 'وحد بوابة العربية ٧٠٪ (مختلف عنه)', S.cfg().gates.trucks.min);
const miss = S.gate('drivers', 'NO-DRV');
ok(miss.ok === false && /غير موجود/.test(miss.why), 'سواق مش موجود = السجل غير موجود', miss.why);
D.db.prepare("INSERT INTO drivers (code, name) VALUES ('D-BARE','سواق فاضي')").run();
D.db.prepare("INSERT INTO drivers (code, name, national_id, license_no) VALUES ('D-HALF','سواق نص','29001011234567','LIC-1')").run();
const bare = S.gate('drivers', 'D-BARE');
ok(bare.ok === false && bare.score === 0, 'سواق من غير مستندات = ٠٪ والعدّاد مقفول', [bare.score, bare.ok]);
ok(bare.min === 60, 'والرد بيقول الحد ٦٠', bare.min);
const half = S.gate('drivers', 'D-HALF');
ok(half.score > 0 && half.score < 60 && half.ok === false, 'الرقم القومي والرخصة لوحدهم مش كفاية', [half.score, half.ok]);
ok(Array.isArray(half.missing) && half.missing.length > 0, 'والناقص مسمّى', half.missing);
ok(typeof half.why === 'string' && /٪/.test(half.why), 'والسبب فيه النسبة والحد', half.why);
done();
