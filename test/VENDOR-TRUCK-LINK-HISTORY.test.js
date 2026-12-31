'use strict';
// ============================================================================
// P40 · VENDOR-TRUCK-LINK-HISTORY — تاريخ ربط العربية بالمزود (API + REPORT + TEST)
// التيست بينادي الكود الحقيقي (vendortrucklinks.js).
//   node test/VENDOR-TRUCK-LINK-HISTORY.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vtlink');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const L = require(path.join(ROOT, 'vendortrucklinks'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-L1', 'مزود أول', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-L2', 'مزود تاني', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO trucks(code,head_plate,type,status) VALUES(?,?,?,?)", 'TR-L1', 'LNK-1', 'تريلا', 'متاحة');

const staff = { id: 1, role: 'operations', username: 'qa.ops' };
const supplier = { id: 5, role: 'portal', party: 'SP-L1', username: 'spl1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: staff, res: {}, body: null, url: new URL('http://x/api/vendor-admin/trucks') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await L.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  // ربط أول
  let r = await call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'link'], method: 'POST', body: { supplier: 'SP-L1', reason: 'شراء العربية' } });
  ok(r.c.sent.code === 200 && r.c.sent.payload.supplier === 'SP-L1', '١) ربط العربية بمزود أول ⇒ ٢٠٠', JSON.stringify(r.c.sent.payload));
  ok(D.db.prepare("SELECT supplier FROM trucks WHERE code='TR-L1'").get().supplier === 'SP-L1', '٢) عمود المزود على العربية اتحدّث', '');
  await expectThrow('نفس الربط تاني ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'link'], method: 'POST', body: { supplier: 'SP-L1' } }), 400);

  // نقل لمزود تاني
  r = await call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'link'], method: 'POST', body: { supplier: 'SP-L2', reason: 'نقل ملكية' } });
  ok(r.c.sent.payload.previous === 'SP-L1' && r.c.sent.payload.supplier === 'SP-L2', '٣) نقل لمزود تاني بيرجّع السابق والجديد', JSON.stringify(r.c.sent.payload));

  // التاريخ
  r = await call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'history'], method: 'GET' });
  const rows = r.c.sent.payload.rows;
  ok(rows.length === 2, '٤) التاريخ فيه صفين (ربط أول + نقل)', 'count=' + rows.length);
  const ended = rows.find((x) => x.status === L.ENDED), act = rows.find((x) => x.status === L.ACTIVE);
  ok(!!ended && ended.supplier === 'SP-L1' && !!ended.to_at, '٥) الصف القديم اتقفل بتاريخ ومزود صحيح', JSON.stringify(ended && { s: ended.supplier, to: ended.to_at }));
  ok(!!act && act.supplier === 'SP-L2' && act.by_user === 'qa.ops', '٦) الصف النشط للمزود الجديد ومين عمله متسجل', JSON.stringify(act && { s: act.supplier, by: act.by_user }));

  // الصلاحية
  await expectThrow('المزود مايربطش عربية بنفسه ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'link'], method: 'POST', u: supplier, body: { supplier: 'SP-L1' } }), 403);
  await expectThrow('المزود مايقراش التاريخ ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'trucks', 'history'], method: 'GET', u: supplier }), 403);

  // التقرير
  r = await call({ p: ['vendor-admin', 'trucks', 'history'], method: 'GET' });
  const row = r.c.sent.payload.rows.find((x) => x.truck === 'TR-L1');
  ok(!!row && row.links === 2 && row.supplier === 'SP-L2', '٧) التقرير بيعرض العربية بعدد روابطها ومزودها الحالي', JSON.stringify(row));
  ok(r.c.sent.payload.totals.active_links >= 1, '٨) إجماليات التقرير فيها الروابط النشطة', JSON.stringify(r.c.sent.payload.totals));

  // فك الربط
  await expectThrow('فك ربط بلا سبب ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'unlink'], method: 'POST', body: {} }), 400);
  r = await call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'unlink'], method: 'POST', body: { reason: 'العربية اتباعت' } });
  ok(r.c.sent.code === 200 && r.c.sent.payload.unlinked === 'SP-L2', '٩) فك الربط بسبب ⇒ ٢٠٠', JSON.stringify(r.c.sent.payload));
  ok(D.db.prepare("SELECT supplier FROM trucks WHERE code='TR-L1'").get().supplier === null, '١٠) العربية بقت بلا مزود', '');
  const h2 = L.historyOf('TR-L1');
  ok(h2.length === 2 && h2.filter((x) => x.status === L.ACTIVE).length === 0 && h2.every((x) => !!x.to_at), '١١) مفيش رابط نشط بعد الفك والصف الأخير اتقفل بتاريخ', JSON.stringify(h2.map((x) => [x.supplier, x.status])));
  await expectThrow('فك ربط تاني ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'trucks', 'TR-L1', 'unlink'], method: 'POST', body: { reason: 'تاني' } }), 404);

  console.log('RESULT VENDOR-TRUCK-LINK-HISTORY pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
