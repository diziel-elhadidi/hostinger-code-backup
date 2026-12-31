'use strict';
// ============================================================================
// P40 · UJ-NEW-26 (ذاكرة ديزل — صف 1790) · سوق المنتجات — طبقة فوق الموجود
//   ١) المعروض = كتالوج المزود المعتمد بس   ٢) البند اللي بانتظار التدقيق مايظهرش
//   ٣) بند مخزونه صفر مايظهرش              ٤) فلتر التصنيف
//   ٥) الشراء بيعمل صف في vendor_purchase_requests (مفيش جدول طلبات تاني)
//   ٦) الشراء من بند مش معتمد ⇒ ٤٠٠        ٧) من غير عربية ⇒ ٤٠٠
//   ٨) من غير ربط دور المشتري ⇒ ٤٠٣       ٩) طلبات المشتري هو
//   node test/MARKET-LISTINGS-ORDER.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('market');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const MK = require(path.join(ROOT, 'marketplace'));
const VC = require(path.join(ROOT, 'vendorcatalog'));

D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-M1','تاجر أول','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES('TR-M1','PRT-M1','متاحة')").run();
const ins = (party, item, cat, price, stock, st) => D.db.prepare('INSERT INTO vendor_catalog(party,item,category,price,stock,unit,status) VALUES(?,?,?,?,?,?,?)').run(party, item, cat, price, stock, 'قطعة', st);
ins('SP-M1', 'فلتر زيت', 'قطع غيار', 250, 10, 'معتمد');
ins('SP-M1', 'زيت 15W40', 'زيت', 900, 5, 'معتمد');
ins('SP-M1', 'كاوتش 11R22.5', 'كاوتش', 4000, 0, 'معتمد');
ins('SP-M1', 'بند لسه', 'قطع غيار', 100, 3, 'بانتظار التدقيق');

D.db.prepare("INSERT INTO account_role_links(user_id,party,role,set_by,at) VALUES(81,'OW-1','buyer','qa','2026-12-31')").run();
const buyer = { id: 81, role: 'portal', party: 'OW-1', username: 'own.qa' };
const nolink = { id: 82, role: 'portal', party: 'OW-1', username: 'own.no' };
const status = (fn) => { try { fn(); return 200; } catch (e) { return e.status; } };

(async () => {
  try {
    const L = MK.listings({});
    ok(L.length === 2 && L.every((x) => x.item !== 'بند لسه'), '١) المعروض = المعتمد بس', JSON.stringify(L.map((x) => x.item)));
    ok(!L.some((x) => x.item === 'بند لسه'), '٢) اللي بانتظار التدقيق مايظهرش');
    ok(!L.some((x) => x.item === 'كاوتش 11R22.5'), '٣) مخزون صفر مايظهرش');
    ok(MK.listings({ kind: 'زيت' }).length === 1, '٤) فلتر التصنيف');

    const o = MK.order({ party: 'SP-M1', item: 'فلتر زيت', truck: 'TR-M1', qty: 2 }, buyer);
    const n = D.db.prepare('SELECT COUNT(*) c FROM vendor_purchase_requests').get().c;
    ok(o.status === 'مطلوب' && n === 1, '٥) الشراء بيعمل طلب شراء على مسار المزود (مفيش جدول تاني)', 'rows=' + n);

    ok(status(() => MK.order({ party: 'SP-M1', item: 'بند لسه', truck: 'TR-M1' }, buyer)) === 400, '٦) بند مش معتمد ⇒ ٤٠٠');
    ok(status(() => MK.order({ party: 'SP-M1', item: 'زيت 15W40' }, buyer)) === 400, '٧) من غير عربية ⇒ ٤٠٠');
    ok(status(() => MK.order({ party: 'SP-M1', item: 'زيت 15W40', truck: 'TR-M1' }, nolink)) === 403, '٨) من غير ربط دور المشتري ⇒ ٤٠٣');
    ok(MK.myOrders(buyer, {}).length === 1, '٩) طلبات المشتري هو', String(MK.myOrders(buyer, {}).length));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT MARKET-LISTINGS-ORDER pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
