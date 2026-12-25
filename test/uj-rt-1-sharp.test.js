'use strict';
// uj-rt-1-sharp.test.js — UJ-RT-1 «سعر مرجعي لكل مسار ونوع عربية»: الحد الأدنى بيتسجل لكل خط (من/إلى/عربية/عملة)،
// والتحديث على نفس الخط بيعدّل الصف مش بيضيف صف تاني، والأخص بيتقدّم على الأعم، والصلاحية للمالك/الأدمن بس.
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




const P = require(path.join(ROOT, 'pricepolicy'));
P.ensure();
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };

const a = P.upsertFloor({ to: 'القاهرة', min_price: 5000, unit: 'ج.م' }, { username: 'owner' });
ok(a && a.id > 0, 'الحد الأدنى بيتسجل لخط جديد', a);
ok(P.listFloors().filter((r) => r.to_place === 'القاهرة').length === 1, 'وبيبان في القايمة مرة واحدة');
const b = P.upsertFloor({ to: 'القاهرة', min_price: 6200, unit: 'ج.م' }, { username: 'owner' });
ok(b.updated === true && b.id === a.id, 'نفس الخط تاني = تحديث للصف القائم مش صف جديد', b);
const rows = P.listFloors().filter((r) => r.to_place === 'القاهرة');
ok(rows.length === 1 && +rows[0].min_price === 6200, 'والقيمة اتعدلت لـ٦٢٠٠ من غير تكرار', rows.map((r) => r.min_price));
let bad = null; try { P.upsertFloor({ to: 'القاهرة', min_price: 0 }, { username: 'owner' }); } catch (e) { bad = e; }
ok(bad && bad.status === 400, 'حد أدنى صفر = مرفوض ٤٠٠', bad && bad.message);
let noTo = null; try { P.upsertFloor({ min_price: 100 }, { username: 'owner' }); } catch (e) { noTo = e; }
ok(noTo && noTo.status === 400, 'من غير وجهة = مرفوض ٤٠٠');
// الأخص بيتقدّم: حد لعربية مبردة على نفس الخط
P.upsertFloor({ to: 'القاهرة', truck: 'مبردة', min_price: 9000, unit: 'ج.م' }, { username: 'owner' });
const specific = P.minFor({ to: 'القاهرة', truck: 'مبردة' });
ok(specific && +specific.min_price === 9000, 'الخط الأخص (بعربية) بيتقدّم على العام', specific);
const generic = P.minFor({ to: 'القاهرة', truck: 'عادية' });
ok(generic && +generic.min_price === 6200, 'والعربية التانية بتاخد الحد العام', generic);
// الصلاحية
ok(P.canWrite({ role: 'admin' }) === true, 'الأدمن بيكتب', P.canWrite({ role: 'admin' }));
ok(P.canWrite({ role: 'client' }) === false, 'العميل ما بيكتبش', P.canWrite({ role: 'client' }));
done();
