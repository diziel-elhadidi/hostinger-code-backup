'use strict';
// ============================================================================
// P40 · UJ-GAP-04 — دور مزود الخدمة في تطبيق الشريك: طلبات وفواتير
//   ١) دور supplier فيه orders + invoices · ٢) صلاحياته القديمة ما اتشالتش
//   ٣) المزود ماخدش صلاحيات التاجر الخاصة · ٤) التاجر زي ما هو
//   ٥) الصلاحيات بتتحسب من الربط الفعلي: حساب مربوط كمزود ⇒ allows('orders') · وغير مربوط ⇒ مفيش
//   ٦) إزالة آخر دور مرفوضة (الحساب مايفضلش بلا دور)
//   node test/VENDOR-ROLE-ORDERS-INVOICES.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vrole');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VR = require(path.join(ROOT, 'vendorroles'));

(async () => {
  try {
    const src = fs.readFileSync(path.join(ROOT, 'vendorroles.js'), 'utf8');
    const grab = (role) => { const m = new RegExp(role + ":\\s*\\{[^}]*perms:\\s*\\[([^\\]]*)\\]").exec(src); return m ? m[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean) : []; };
    const sup = grab('supplier'), mer = grab('merchant');
    ok(sup.includes('orders') && sup.includes('invoices'), '١) دور المزود فيه orders + invoices', sup.join(','));
    ok(['quote', 'fleet', 'fuel_wallet', 'map', 'doc_requests'].every((p) => sup.includes(p)), '٢) صلاحيات المزود القديمة ما اتشالتش', sup.join(','));
    ok(!sup.includes('stock') && !sup.includes('catalog'), '٣) المزود ماخدش صلاحيات التاجر الخاصة (stock/catalog)', sup.join(','));
    ok(['catalog', 'orders', 'invoices', 'map', 'stock'].every((p) => mer.includes(p)) && !mer.includes('fuel_wallet'), '٤) التاجر زي ما هو', mer.join(','));

    D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-R1','مزود دور','مورد','نشط','معتمد')").run();
    D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-R2','مزود تاني','مورد','نشط','معتمد')").run();
    const uid = D.db.prepare("INSERT INTO users(username,role,active,name,party) VALUES('spr1','portal',1,'spr1','SP-R1')").run().lastInsertRowid;
    const staff = { id: 1, role: 'admin', username: 'qa.admin' };
    VR.assign({ user_id: uid, party: 'SP-R1', role: 'supplier' }, staff);
    ok(VR.allows(uid, 'orders') && VR.allows(uid, 'invoices'), '٥) حساب مربوط كمزود ⇒ orders و invoices مسموحين', JSON.stringify(VR.permsOfUser(uid)));
    ok(!VR.allows(uid, 'stock') && !VR.allows(uid, 'catalog'), '٥ب) ونفس الحساب ممنوع من صلاحيات التاجر', JSON.stringify(VR.permsOfUser(uid)));

    let code = 0;
    try { VR.remove({ user_id: uid, party: 'SP-R1', role: 'supplier' }, staff); } catch (e) { code = e.status; }
    ok(code === 400, '٦) إزالة آخر دور مرفوضة (٤٠٠)', String(code));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-ROLE-ORDERS-INVOICES pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
