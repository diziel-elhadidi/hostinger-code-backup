'use strict';
// ============================================================================
// P40 · VENDOR-PRICE-BY-REGION-CUSTOMER — قوايم أسعار المزود بأولوية معلنة
// التيست بينادي الكود الحقيقي (vendorprice.js).
//   node test/VENDOR-PRICE-BY-REGION-CUSTOMER.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vprice');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VP = require(path.join(ROOT, 'vendorprice'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-P1', 'مزود أسعار', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-P2', 'مزود تاني', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'spp1', 'portal', 'SP-P1', 1, 'مزود أسعار');

const vendor = { id: 5, role: 'portal', party: 'SP-P1', username: 'spp1' };
const staff = { id: 1, role: 'data', username: 'qa.data' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: vendor, res: {}, body: null, url: new URL('http://x/api/vendor-admin/prices') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VP.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  try {
    // PERM + تحقق
    await expectThrow('المزود مايحددش سعر لمزود تاني ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { party: 'SP-P2', item: 'فلتر', price: 100 } }), 403);
    await expectThrow('سعر صفر ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { item: 'فلتر', price: 0 } }), 400);
    await expectThrow('قايمة منطقة بلا قيمة ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { item: 'فلتر', scope_type: 'region', price: 100 } }), 400);
    await expectThrow('نوع قايمة غلط ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { item: 'فلتر', scope_type: 'city', price: 100 } }), 400);

    // ٣ قوايم: افتراضي ١٠٠ · القاهرة ١١٠ · عميل CD-1 ١٢٠
    await call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { item: 'فلتر زيت', price: 100, unit: 'قطعة' } });
    await call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { item: 'فلتر زيت', scope_type: 'region', scope_value: 'القاهرة', price: 110 } });
    await call({ p: ['vendor-admin', 'prices'], method: 'POST', body: { item: 'فلتر زيت', scope_type: 'customer', scope_value: 'CD-1', price: 120 } });

    // الأولوية: العميل > المنطقة > الافتراضي
    let r = VP.resolve('SP-P1', 'فلتر زيت', { customer: 'CD-1', region: 'القاهرة' });
    ok(r && r.price === 120 && r.scope_type === 'customer', '١) عميل داخل منطقة ⇒ سعر العميل (١٢٠)', JSON.stringify({ p: r && r.price, s: r && r.scope_type }));
    r = VP.resolve('SP-P1', 'فلتر زيت', { region: 'القاهرة' });
    ok(r && r.price === 110 && r.scope_type === 'region', '٢) منطقة بلا عميل ⇒ سعر المنطقة (١١٠)', JSON.stringify({ p: r && r.price, s: r && r.scope_type }));
    r = VP.resolve('SP-P1', 'فلتر زيت', { region: 'الجيزة' });
    ok(r && r.price === 100 && r.scope_type === 'default', '٣) منطقة بلا قاعدة ⇒ الافتراضي (١٠٠)', JSON.stringify({ p: r && r.price, s: r && r.scope_type }));
    r = VP.resolve('SP-P1', 'بند مش موجود', {});
    ok(r === null, '٤) بند بلا قواعد ⇒ null', JSON.stringify(r));

    // تعارض قايمتين لنفس النطاق: الأولوية المعلنة هي اللي بتحكم
    await call({ p: ['vendor-admin', 'prices'], method: 'POST', u: staff, body: { party: 'SP-P1', item: 'فلتر زيت', scope_type: 'region', scope_value: 'الإسكندرية', price: 200, priority: 5 } });
    await call({ p: ['vendor-admin', 'prices'], method: 'POST', u: staff, body: { party: 'SP-P1', item: 'فلتر زيت', scope_type: 'region', scope_value: 'الإسكندرية', price: 150, priority: 40 } });
    // نفس (نوع · قيمة) = قاعدة واحدة بتتحدث، فبنعمل تعارض حقيقي بين منطقتين متساويتين في التخصيص بمحاكاة صف تاني بأولوية أعلى
    D.db.prepare("INSERT INTO vendor_price_rules(party,item,scope_type,scope_value,price,priority,active,set_by,set_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
      .run('SP-P1', 'فلتر زيت', 'region', 'الإسكندرية', 175, 40, 1, 'qa.data', D.now(), D.now());
    r = VP.resolve('SP-P1', 'فلتر زيت', { region: 'الإسكندرية' });
    ok(!!r && r.price === 175 && r.candidates >= 2, '٥) تعارض قايمتين لنفس المنطقة ⇒ الأعلى أولوية (٤٠) بتحكم (١٧٥)', 'price=' + (r && r.price) + ' cand=' + (r && r.candidates));

    // التقرير + الفروقات
    r = await call({ p: ['vendor-admin', 'prices', 'report'], method: 'GET', u: staff });
    const rep = r.c.sent.payload;
    ok(rep.totals.rules >= 5, '٦) التقرير فيه كل القواعد', JSON.stringify(rep.totals));
    const d = rep.diffs.find((x) => x.item === 'فلتر زيت');
    ok(!!d && Array.isArray(d.prices) && d.prices.length >= 3 && !!d.winner, '٧) تقرير الفروقات بيوري فروق السعر والفايز', 'prices=' + (d ? d.prices.join('/') : 'none'));

    // قراءة مزود لأسعاره مقابل مزود تاني + الحذف
    r = await call({ p: ['vendor-admin', 'prices'], method: 'GET', u: vendor });
    ok(r.c.sent.code === 200 && r.c.sent.payload.party === 'SP-P1', '٨) المزود بيقرا قوايمه', '');
    await expectThrow('المزود مايقراش قوايم مزود تاني ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'prices'], method: 'GET', u: vendor, url: new URL('http://x/api/vendor-admin/prices?party=SP-P2') }), 403);
    const rid = VP.rulesOf('SP-P1').find((x) => x.scope_type === 'customer').id;
    await expectThrow('حذف قاعدة مش موجودة ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'prices', 'delete'], method: 'POST', u: vendor, body: { id: 999999 } }), 404);
    r = await call({ p: ['vendor-admin', 'prices', 'delete'], method: 'POST', u: vendor, body: { id: rid } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.deleted === rid, '٩) المزود بيحذف قاعدته', '');
    r = VP.resolve('SP-P1', 'فلتر زيت', { customer: 'CD-1', region: 'القاهرة' });
    ok(r && r.price === 110, '١٠) بعد حذف قاعدة العميل ⇒ المنطقة بتحكم (١١٠)', JSON.stringify(r && r.price));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-PRICE-BY-REGION-CUSTOMER pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
