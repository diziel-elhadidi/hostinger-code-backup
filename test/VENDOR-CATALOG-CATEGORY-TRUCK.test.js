'use strict';
// ============================================================================
// P40 · UJ-NEW-26 / 1199 — تصنيف بند المزود وربطه بعربية
//   التصنيف (قطع غيار · زيت · كاوتش · سولار · كروت · خدمة) مصدره واحد في vendorcatalog،
//   والربط بالعربية بيمشي على جدول طلب الشراء (vendor_purchase_requests) مش كيان جديد.
//   ١) بند بتصنيف «قطع غيار» ⇒ ٢٠٠ وبيتخزن · ٢) تصنيف مش في القايمة ⇒ ٤٠٠
//   ٣) فلتر الكتالوج بالتصنيف · ٤) فلتر بتصنيف مجهول ⇒ ٤٠٠
//   ٥) طلب شراء بنوع من نفس القايمة ⇒ ٢٠٠ · ٦) نوع برّه القايمة ⇒ ٤٠٠
//   ٧) الطلب مربوط بعربية وبيتقرا بفلتر العربية
//   node test/VENDOR-CATALOG-CATEGORY-TRUCK.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vcat');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VC = require(path.join(ROOT, 'vendorcatalog'));
const VP = require(path.join(ROOT, 'vendorpurchase'));

D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-C1','مزود كتالوج','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-C1','CAT-1','متاحة')").run();
const staff = { id: 1, role: 'operations', username: 'qa.ops' };
const vendor = { id: 9, role: 'portal', party: 'SP-C1', username: 'spc1' };
const status = (fn) => { try { fn(); return 200; } catch (e) { return e.status; } };

(async () => {
  try {
    ok(JSON.stringify(VC.CATEGORIES) === JSON.stringify(['قطع غيار', 'زيت', 'كاوتش', 'سولار', 'كروت', 'خدمة']), '٠) التصنيفات الستة من مصدر واحد', JSON.stringify(VC.CATEGORIES));
    const a = VC.upsert({ party: 'SP-C1', item: 'فلتر زيت', price: 300, category: 'قطع غيار' }, staff);
    ok(a.item && a.item.category === 'قطع غيار', '١) بند بتصنيف «قطع غيار» اتخزن', JSON.stringify(a.item && a.item.category));
    ok(status(() => VC.upsert({ party: 'SP-C1', item: 'بند غلط', price: 100, category: 'حاجة تانية' }, staff)) === 400, '٢) تصنيف مش في القايمة ⇒ ٤٠٠');
    VC.upsert({ party: 'SP-C1', item: 'زيت 15W40', price: 900, category: 'زيت' }, staff);
    const oils = VC.catalogOf('SP-C1', 'زيت');
    ok(oils.length === 1 && oils[0].item === 'زيت 15W40', '٣) فلتر الكتالوج بالتصنيف', JSON.stringify(oils.map((x) => x.item)));
    const ctx = { p: ['vendor-admin', 'catalog'], method: 'GET', u: staff, res: {}, url: new URL('http://x/api/vendor-admin/catalog?party=SP-C1&category=' + encodeURIComponent('مش موجود')), readBody: async () => ({}), send: () => { } };
    let c4 = 0; try { await VC.route(ctx); } catch (e) { c4 = e.status; }
    ok(c4 === 400, '٤) فلتر بتصنيف مجهول في الراوت ⇒ ٤٠٠', String(c4));

    const pr = VP.create({ party: 'SP-C1', item: 'فلتر زيت', kind: 'قطع غيار', truck: 'TR-C1', qty: 1 }, staff);
    ok(pr.status === 'مطلوب', '٥) طلب شراء بنوع من نفس قايمة الكتالوج ⇒ ٢٠٠', JSON.stringify(pr.kind));
    ok(status(() => VP.create({ party: 'SP-C1', item: 'حاجة', kind: 'نوع مش موجود', truck: 'TR-C1' }, staff)) === 400, '٦) نوع برّه القايمة ⇒ ٤٠٠');
    const byTruck = VP.list({ truck: 'TR-C1' }, vendor);
    ok(byTruck.rows.length === 1 && byTruck.rows[0].truck === 'TR-C1', '٧) الطلب مربوط بعربية وبيتقرا بفلتر العربية', JSON.stringify(byTruck.rows.map((r) => r.truck)));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-CATALOG-CATEGORY-TRUCK pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
