'use strict';
// ============================================================================
// P40 · VENDOR-VS-MERCHANT-ROLE-SPLIT — دورين على نفس الحساب بصلاحيات مستقلة
// التيست بينادي الكود الحقيقي (vendorroles.js).
//   node test/VENDOR-VS-MERCHANT-ROLE-SPLIT.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vroles');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VR = require(path.join(ROOT, 'vendorroles'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-RL1', 'طرف بدورين', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'sprl1', 'portal', 'SP-RL1', 1, 'حساب بدورين');
ins("INSERT INTO users(username,role,active,name) VALUES(?,?,?,?)", 'qa.data', 'data', 1, 'مسؤول بيانات');
const UID = D.db.prepare("SELECT id FROM users WHERE username='sprl1'").get().id;

const staff = { id: 1, role: 'data', username: 'qa.data' };
const self = { id: UID, role: 'portal', party: 'SP-RL1', username: 'sprl1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: staff, res: {}, body: null, url: new URL('http://x/api/vendor-admin/roles') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VR.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  try {
    // PERM + تحقق
    await expectThrow('الحساب مايديرش أدواره بنفسه ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', u: self, body: { user_id: UID, party: 'SP-RL1', role: 'merchant' } }), 403);
    await expectThrow('دور غلط ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'owner' } }), 400);
    await expectThrow('حساب مش موجود ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', body: { user_id: 999999, party: 'SP-RL1', role: 'merchant' } }), 404);
    await expectThrow('طرف مش موجود ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', body: { user_id: UID, party: 'SP-NOPE', role: 'merchant' } }), 404);

    // تعيين دورين
    let r = await call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'supplier' } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.roles.length === 1, '١) تعيين دور «مزود» ⇒ ٢٠٠', JSON.stringify(r.c.sent.payload.roles));
    r = await call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'merchant' } });
    ok(r.c.sent.payload.roles.length === 2, '٢) نفس الحساب بقى عليه دورين (مزود + تاجر)', JSON.stringify(r.c.sent.payload.roles.map((x) => x.role)));
    r = await call({ p: ['vendor-admin', 'roles', 'assign'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'merchant' } });
    ok(r.c.sent.payload.already === true, '٣) إعادة تعيين نفس الدور مايكررش', JSON.stringify(r.c.sent.payload.already));

    // الصلاحيات مستقلة
    const perms = VR.permsOfUser(UID);
    ok(perms.includes('quote') && perms.includes('catalog'), '٤) الصلاحيات المجمّعة فيها صلاحيات الدورين', JSON.stringify(perms));
    ok(!VR.ROLES.merchant.perms.includes('quote') && !VR.ROLES.merchant.perms.includes('fleet'), '٥) صلاحيات التاجر مافيهاش شاشات المزود (عروض/أسطول)', JSON.stringify(VR.ROLES.merchant.perms));
    ok(!VR.ROLES.supplier.perms.includes('catalog') && !VR.ROLES.supplier.perms.includes('stock'), '٦) صلاحيات المزود مافيهاش كتالوج/مخزون التاجر', JSON.stringify(VR.ROLES.supplier.perms));
    r = await call({ p: ['vendor-admin', 'roles', 'check'], method: 'GET', url: new URL('http://x/api/vendor-admin/roles/check?user=' + UID + '&perm=quote') });
    ok(r.c.sent.payload.allowed === true, '٧) فحص صلاحية «عروض» للحساب ⇒ مسموح بدور المزود', JSON.stringify(r.c.sent.payload));
    r = await call({ p: ['vendor-admin', 'roles', 'check'], method: 'GET', url: new URL('http://x/api/vendor-admin/roles/check?user=' + UID + '&perm=settlements') });
    ok(r.c.sent.payload.allowed === false, '٨) صلاحية مش في أي دور ⇒ مرفوضة', JSON.stringify(r.c.sent.payload));

    // إزالة دور: مسموح لو فيه غيره، وممنوع لو آخر دور
    r = await call({ p: ['vendor-admin', 'roles', 'remove'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'supplier' } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.roles.length === 1 && r.c.sent.payload.roles[0].role === 'merchant', '٩) إزالة دور المزود ⇒ فضل التاجر', JSON.stringify(r.c.sent.payload.roles.map((x) => x.role)));
    ok(VR.allows(UID, 'quote') === false && VR.allows(UID, 'catalog') === true, '١٠) بعد إزالة المزود: «عروض» اتقفلت والكتالوج فضل مفتوح', '');
    await expectThrow('إزالة آخر دور ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'roles', 'remove'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'merchant' } }), 400);
    await expectThrow('إزالة دور مش موجود ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'roles', 'remove'], method: 'POST', body: { user_id: UID, party: 'SP-RL1', role: 'supplier' } }), 404);

    // قراءة الأدوار
    r = await call({ p: ['vendor-admin', 'roles'], method: 'GET', u: self });
    ok(r.c.sent.code === 200 && r.c.sent.payload.user_id === UID, '١١) الحساب بيقرا أدواره هو', '');
    const other = D.db.prepare("SELECT id FROM users WHERE username='qa.data'").get().id;
    await expectThrow('الحساب مايقراش أدوار حساب تاني ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'roles'], method: 'GET', u: self, url: new URL('http://x/api/vendor-admin/roles?user=' + other) }), 403);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-VS-MERCHANT-ROLE-SPLIT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
