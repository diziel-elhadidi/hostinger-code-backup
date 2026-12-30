'use strict';
// uj-rt-2-sharp.test.js — UJ-RT-2 «تحديثه بالسوق وتاريخه»: كل تعديل على الحد الأدنى بيتسجل بتاريخه ومين عمله،
// والصف بيتحدّث مش بيتكرر، والتعديل بيبان في التدقيق (قبل/بعد).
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
const a = P.upsertFloor({ to: 'أسوان', min_price: 4000 }, { username: 'مدير' });
const r1 = P.listFloors().find((r) => r.id === a.id);
ok(!!r1.created_at && r1.updated_at == null, 'الصف الجديد ليه تاريخ إنشاء، وupdated_at فاضي لحد ما يتعدّل', [r1.created_at, r1.updated_at]);
ok(r1.created_by === 'مدير' && r1.updated_by == null, 'ومكتوب مين عمله (ومن غير مين عدّله لأنه لسه جديد)', [r1.created_by, r1.updated_by]);
const before = r1.updated_at;
const b = P.upsertFloor({ to: 'أسوان', min_price: 4500 }, { username: 'مالك' });
ok(b.updated === true && b.id === a.id, 'التعديل على نفس الخط = تحديث لنفس الصف', b);
const r2 = P.listFloors().find((r) => r.id === a.id);
ok(+r2.min_price === 4500, 'القيمة الجديدة محفوظة', r2.min_price);
ok(r2.updated_by === 'مالك', 'ومكتوب مين عدّله آخر مرة', r2.updated_by);
ok(!!r2.updated_at && r2.created_at && String(r2.updated_at) >= String(r2.created_at), 'وتاريخ التحديث اتسجل بعد الإنشاء', [r2.created_at, r2.updated_at]);
const aud = D.db.prepare("SELECT detail FROM audit WHERE action='price_floor_update' AND code=? ORDER BY id DESC LIMIT 1").get(String(a.id));
ok(!!aud, 'التعديل متسجل في التدقيق');
let det = null; try { det = JSON.parse(aud.detail); } catch (e) { det = null; }
ok(det && +det.before === 4000 && +det.after === 4500, 'والتدقيق فيه قبل/بعد (٤٠٠٠ → ٤٥٠٠)', det);
done();
