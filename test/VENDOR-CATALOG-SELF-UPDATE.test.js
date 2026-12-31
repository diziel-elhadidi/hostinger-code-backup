'use strict';
// ============================================================================
// P40 · VENDOR-CATALOG-SELF-UPDATE — المزود يحدّث سعره/مخزونه + تدقيق الموظف + إشعار + تقرير
// التيست بينادي الكود الحقيقي (vendorcatalog.js).
//   node test/VENDOR-CATALOG-SELF-UPDATE.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vcatalog');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VC = require(path.join(ROOT, 'vendorcatalog'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-K1', 'مزود كتالوج', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-K2', 'مزود تاني', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'spk1', 'portal', 'SP-K1', 1, 'مزود كتالوج');
ins("INSERT INTO users(username,role,active,name) VALUES(?,?,?,?)", 'qa.data', 'data', 1, 'مسؤول بيانات');   // مستلم إشعار تغيير السعر

const vendor = { id: 5, role: 'portal', party: 'SP-K1', username: 'spk1' };
const staff = { id: 1, role: 'data', username: 'qa.data' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: vendor, res: {}, body: null, url: new URL('http://x/api/vendor-admin/catalog') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VC.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  try {
    // PERM
    await expectThrow('المزود مايعدّلش بند مزود تاني ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'catalog'], method: 'POST', u: vendor, body: { party: 'SP-K2', item: 'فلتر زيت', price: 100 } }), 403);
    await expectThrow('سعر صفر ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'catalog'], method: 'POST', body: { item: 'فلتر زيت', price: 0 } }), 400);
    await expectThrow('المزود مايدقّقش ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'catalog', 'approve'], method: 'POST', u: vendor, body: { party: 'SP-K1', item: 'فلتر زيت', ok: true } }), 403);

    // إضافة بند جديد من المزود ⇒ بانتظار التدقيق
    let r = await call({ p: ['vendor-admin', 'catalog'], method: 'POST', u: vendor, body: { party: 'SP-K1', item: 'فلتر زيت', price: 250, stock: 40, unit: 'قطعة' } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.item.status === VC.PENDING, '١) بند جديد من المزود ⇒ «بانتظار التدقيق»', JSON.stringify(r.c.sent.payload.item && r.c.sent.payload.item.status));
    const staffNotif = D.db.prepare("SELECT title FROM notifications WHERE user_id=(SELECT id FROM users WHERE username='qa.data') ORDER BY id DESC LIMIT 1").get();
    ok(!!staffNotif && /تغيير سعر/.test(String(staffNotif.title || '')), '٢) الإشعار رايح لفريق العمل مش للمزود', JSON.stringify(staffNotif));

    // الموظف يعتمد
    r = await call({ p: ['vendor-admin', 'catalog', 'approve'], method: 'POST', u: staff, body: { party: 'SP-K1', item: 'فلتر زيت', ok: true } });
    const row = r.c.sent.payload.item;
    ok(row.status === VC.OK && row.price === 250, '٣) اعتماد الموظف ⇒ السعر ٢٥٠ «معتمد»', JSON.stringify({ s: row.status, p: row.price }));

    // تغيير السعر من المزود ⇒ تدقيق، والسعر القديم لسه شغال
    r = await call({ p: ['vendor-admin', 'catalog'], method: 'POST', u: vendor, body: { party: 'SP-K1', item: 'فلتر زيت', price: 300, stock: 35 } });
    const after = VC.rowOf('SP-K1', 'فلتر زيت');
    ok(after.status === VC.PENDING && after.price === 250 && after.new_price === 300, '٤) تغيير سعر ⇒ بانتظار التدقيق والسعر القديم لسه هو المعتمد', JSON.stringify({ s: after.status, old: after.price, neu: after.new_price }));
    ok(after.stock === 35, '٥) المخزون اتحدّث فورًا (مش مستني تدقيق)', String(after.stock));

    // تحديث المخزون بسعر نفسه مايستناش تدقيق
    r = await call({ p: ['vendor-admin', 'catalog'], method: 'POST', u: vendor, body: { party: 'SP-K1', item: 'فلتر زيت', price: 250, stock: 12 } });
    ok(r.c.sent.payload.stock_only === true, '٦) نفس السعر ⇒ تحديث مخزون بس', JSON.stringify(r.c.sent.payload));

    // رفض تغيير سعر
    await call({ p: ['vendor-admin', 'catalog'], method: 'POST', u: vendor, body: { party: 'SP-K1', item: 'فلتر زيت', price: 999, stock: 12 } });
    r = await call({ p: ['vendor-admin', 'catalog', 'approve'], method: 'POST', u: staff, body: { party: 'SP-K1', item: 'فلتر زيت', ok: false, note: 'مبالغ' } });
    const rej = r.c.sent.payload.item;
    ok(rej.status === VC.REJECTED && rej.price === 250, '٧) رفض الموظف ⇒ «مرفوض» والسعر المعتمد فضل ٢٥٠', JSON.stringify({ s: rej.status, p: rej.price }));

    // الإشعار للموظف عند تغيير سعر
    const n = D.db.prepare("SELECT title FROM notifications WHERE title LIKE '%تغيير سعر%' ORDER BY id DESC LIMIT 1").get();
    ok(!!n, '٨) إشعار «تغيير سعر من مزود» اتسجل لفريق العمل', JSON.stringify(n));

    // التقرير + قايمة الانتظار
    r = await call({ p: ['vendor-admin', 'catalog', 'changes'], method: 'GET', u: staff });
    ok(r.c.sent.code === 200 && r.c.sent.payload.totals.changes >= 4, '٩) تقرير التغييرات فيه كل الصفوف', JSON.stringify(r.c.sent.payload.totals));
    r = await call({ p: ['vendor-admin', 'catalog'], method: 'GET', u: staff, url: new URL('http://x/api/vendor-admin/catalog?party=SP-K1') });
    ok(r.c.sent.code === 200 && r.c.sent.payload.rows.length === 1, '١٠) الموظف بيقرا كتالوج أي مزود', '');
    await expectThrow('المزود مايقراش كتالوج مزود تاني ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'catalog'], method: 'GET', u: vendor, url: new URL('http://x/api/vendor-admin/catalog?party=SP-K2') }), 403);
    r = await call({ p: ['vendor-admin', 'catalog'], method: 'GET', u: vendor });
    ok(r.c.sent.code === 200 && r.c.sent.payload.party === 'SP-K1', '١١) المزود بيقرا كتالوجه هو', '');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-CATALOG-SELF-UPDATE pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
