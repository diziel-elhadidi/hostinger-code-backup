'use strict';
// ============================================================================
// P40 · VENDOR-PURCHASE-REQUEST (UJ-VENDOR-15 · UJ-VENDOR-16 · UJ-VENDOR-17)
//   مسار طلب شراء **واحد** مربوط بعربية بيخدم قطعة الغيار والزيت والكاوتش.
//   ١) طلب قطعة غيار مربوط بعربية ⇒ ٢٠٠ · ٢) زيت ⇒ ٢٠٠ · ٣) كاوتش ⇒ ٢٠٠
//   ٤) طلب من غير عربية ⇒ ٤٠٠ · ٥) عربية مش موجودة ⇒ ٤٠٤
//   ٦) المزود بيشوف طلباته بس · ٧) مزود تاني ما يقدرش يقرر على طلب مش عليه ⇒ ٤٠٣
//   ٨) القبول بيسجل السعر · ٩) الرفض من غير سبب ⇒ ٤٠٠ · ١٠) قرار تاني على نفس الطلب ⇒ ٤٠٠
//   node test/VENDOR-PURCHASE-REQUEST.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vpur');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VP = require(path.join(ROOT, 'vendorpurchase'));

D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-Q1','مزود أول','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-Q2','مزود تاني','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-Q1','PRT-1','متاحة')").run();

const staff = { id: 1, role: 'operations', username: 'qa.ops' };
const vendor1 = { id: 7, role: 'portal', party: 'SP-Q1', username: 'spq1' };
const vendor2 = { id: 8, role: 'portal', party: 'SP-Q2', username: 'spq2' };

function status(fn) { try { fn(); return 200; } catch (e) { return e.status; } }

(async () => {
  try {
    const a = VP.create({ party: 'SP-Q1', item: 'فلتر زيت', kind: 'قطعة غيار', truck: 'TR-Q1', qty: 2 }, staff);
    ok(a.status === 'مطلوب' && a.truck === 'TR-Q1', '١) طلب قطعة غيار مربوط بعربية ⇒ مطلوب', JSON.stringify(a));
    const b = VP.create({ party: 'SP-Q1', item: 'زيت موتور 15W40', kind: 'زيت', truck: 'TR-Q1', qty: 20 }, staff);
    ok(b.status === 'مطلوب', '٢) طلب زيت ⇒ مطلوب', b.item);
    const c = VP.create({ party: 'SP-Q1', item: 'كاوتش 11R22.5', kind: 'كاوتش', truck: 'TR-Q1', qty: 4 }, staff);
    ok(c.status === 'مطلوب', '٣) طلب كاوتش ⇒ مطلوب', c.item);

    ok(status(() => VP.create({ party: 'SP-Q1', item: 'بند', kind: 'زيت' }, staff)) === 400, '٤) طلب من غير عربية ⇒ ٤٠٠');
    ok(status(() => VP.create({ party: 'SP-Q1', item: 'بند', kind: 'زيت', truck: 'TR-NOPE' }, staff)) === 404, '٥) عربية مش موجودة ⇒ ٤٠٤');

    const l1 = VP.list({}, vendor1);
    ok(l1.rows.length === 3 && l1.rows.every((r) => r.party === 'SP-Q1'), '٦) المزود بيشوف طلباته بس', String(l1.rows.length));
    ok(status(() => VP.decide({ id: b.id, ok: true, price: 500 }, vendor2)) === 403, '٧) مزود تاني ما يقدرش يقرر على طلب مش عليه ⇒ ٤٠٣');

    const dec = VP.decide({ id: b.id, ok: true, price: 500 }, vendor1);
    ok(dec.status === 'مقبول' && dec.price === 500, '٨) القبول بيسجل السعر', JSON.stringify(dec));
    ok(status(() => VP.decide({ id: c.id, ok: false }, vendor1)) === 400, '٩) الرفض من غير سبب ⇒ ٤٠٠');
    ok(status(() => VP.decide({ id: b.id, ok: false, note: 'خلص' }, vendor1)) === 400, '١٠) قرار تاني على نفس الطلب ⇒ ٤٠٠');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-PURCHASE-REQUEST pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
