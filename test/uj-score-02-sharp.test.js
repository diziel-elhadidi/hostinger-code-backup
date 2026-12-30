'use strict';
// uj-score-02-sharp.test.js — UJ-SCORE-02 «الشارات الأربعة»: أربع شارات بحدود ١٠٠/٨٠/٥٠/٠،
// والنسبة بتقع في أعلى شارة وصلتها، والنسبة المجهولة مالهاش شارة.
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
const list = S.badgeList();
ok(Array.isArray(list) && list.length === 4, 'أربع شارات بالظبط', list.length);
ok(list.map((b) => b.min).join(',') === '100,80,50,0', 'الحدود ١٠٠/٨٠/٥٠/٠ مرتبة تنازلي', list.map((b) => b.min));
ok(list.every((b) => b.ar && b.en && b.tone), 'كل شارة ليها اسم عربي وإنجليزي ولون');
ok(S.badge(100).ar === 'موثق بالكامل', '١٠٠ = موثق بالكامل', S.badge(100).ar);
ok(S.badge(80).ar === 'موثق', '٨٠ بالظبط = موثق (الحد بيدخل)', S.badge(80).ar);
ok(S.badge(79).ar === 'مقبول', '٧٩ = مقبول', S.badge(79).ar);
ok(S.badge(50).ar === 'مقبول', '٥٠ = مقبول', S.badge(50).ar);
ok(S.badge(0).ar === 'ضعيف', '٠ = ضعيف', S.badge(0).ar);
ok(S.badge(null).min === null && S.badge(null).ar === '—', 'نسبة مجهولة = مفيش شارة', S.badge(null));
ok(S.badge('abc').min === null, 'نسبة مش رقم = مفيش شارة', S.badge('abc'));
ok(S.BADGES.length === 4 && S.BADGES[0].min === 100, 'القايمة الافتراضية في الموديول نفسها ٤ شارات', S.BADGES.length);
done();
