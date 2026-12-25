'use strict';
// uj-rt-10-sharp.test.js — UJ-RT-10 «حارس السعر».
// السلوك المطلوب: البيع تحت الحد الأدنى مرفوض دايمًا · السعر الخاص للعميل بيسبق مرجع القايمة ·
// البيع تحت المرجع من غير موافقة مسجّلة على نفس السعر مرفوض · وبموافقة مسجّلة بيعدّي.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-rt10-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'pricepolicy'));
P.ensure();

ok(typeof P.gate === 'function', 'فيه بوابة سعر صريحة (gate)', typeof P.gate);
ok(P.gate({ price: 0 }).code === 'NO_PRICE', 'من غير سعر = NO_PRICE', P.gate({ price: 0 }));

// حد أدنى للخط «القاهرة»
D.db.prepare("INSERT INTO price_floors (to_place, min_price, unit, active) VALUES ('القاهرة', 5000, 'ج.م', 1)").run();
const low = P.gate({ price: 4000, to: 'القاهرة' });
ok(low.ok === false && low.code === 'BELOW_MIN', 'تحت الحد الأدنى = مرفوض BELOW_MIN', low);
ok(low.min_price === 5000, 'والرد بيقول الحد الأدنى ٥٠٠٠', low.min_price);
ok(/الحد الأدنى/.test(low.message || ''), 'والرسالة عربية صريحة عن الحد الأدنى', low.message);

// على المرجع / فوقه
const at = P.gate({ price: 6000, to: 'القاهرة', reference: 5500 });
ok(at.ok === true && at.code === 'AT_REFERENCE', 'على المرجع أو فوقه = عدّى AT_REFERENCE', at);

// تحت المرجع من غير موافقة
const below = P.gate({ price: 5500, to: 'القاهرة', reference: 6000, quote: 'Q-10', line: 1 });
ok(below.ok === false && below.code === 'BELOW_REF', 'تحت المرجع من غير موافقة = مرفوض BELOW_REF', below);
ok(below.discount === 500, 'والخصم محسوب ٥٠٠', below.discount);

// السعر الخاص للعميل بيسبق مرجع القايمة
D.db.prepare("INSERT INTO price_client (client, to_place, price, active) VALUES ('عميل-أ', 'الإسكندرية', 7000, 1)").run();
const spAt = P.gate({ price: 7000, to: 'الإسكندرية', client: 'عميل-أ', reference: 9000 });
ok(spAt.ok === true && spAt.code === 'AT_SPECIAL', 'السعر الخاص بيمسك المرجع: AT_SPECIAL', spAt);
const spBelow = P.gate({ price: 6500, to: 'الإسكندرية', client: 'عميل-أ', reference: 9000 });
ok(spBelow.ok === false && spBelow.code === 'BELOW_REF' && spBelow.special === true, 'وتحت السعر الخاص = مرفوض وبيقول إنه خاص', spBelow);
ok(spBelow.reference === 7000, 'والمرجع هو السعر الخاص ٧٠٠٠ مش مرجع القايمة ٩٠٠٠', spBelow.reference);

// موافقة مسجّلة على نفس السعر بتعدّي
D.db.prepare("INSERT INTO price_below_approvals (quote, line, price, reference, status, approved_by, approved_at) VALUES ('Q-10', 1, 5500, 6000, 'approved', 'مدير', '2026-12-25T10:00:00Z')").run();
const appr = P.gate({ price: 5500, to: 'القاهرة', reference: 6000, quote: 'Q-10', line: 1 });
ok(appr.ok === true && appr.code === 'BELOW_REF_APPROVED', 'بموافقة مسجّلة على نفس السعر = عدّى', appr);
ok(appr.approved_by === 'مدير', 'والرد بيقول مين وافق', appr.approved_by);

// الموافقة على سعر تاني مش سارية
const other = P.gate({ price: 5200, to: 'القاهرة', reference: 6000, quote: 'Q-10', line: 1 });
ok(other.ok === false && other.code === 'BELOW_REF', 'موافقة على ٥٥٠٠ مش بتغطي ٥٢٠٠', other);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
