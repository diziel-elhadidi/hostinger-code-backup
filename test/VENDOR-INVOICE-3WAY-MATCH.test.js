'use strict';
// ============================================================================
// P40 · VENDOR-INVOICE-3WAY-MATCH — مطابقة فاتورة ↔ طلب ↔ استلام قبل الدفع
// التيست بينادي الكود الحقيقي (vendor3way.js).
//   node test/VENDOR-INVOICE-3WAY-MATCH.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('v3way');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const M = require(path.join(ROOT, 'vendor3way'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
const now = () => D.now();
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-M1', 'مزود مطابقة', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'spm1', 'portal', 'SP-M1', 1, 'مزود مطابقة');
// نقلة بطلب مورد ٤٠٠٠
ins("INSERT INTO operations(code,s_rate,tons,status,start_date,created_at) VALUES(?,?,?,?,?,?)", 'OP-M1', 4000, 30, 'تم التسليم', '2026-12-15', now());
const inv = (no, total, op) => ins("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,op_code,created_at) VALUES(?,?,?,?,?,?,?,?)", no, 'SP-M1', 'مزود مطابقة', '2026-12-15', total, 'مفتوحة', op === undefined ? 'OP-M1' : op, now());
inv('INV-M1', 4000);   // مطابقة كاملة
inv('INV-M2', 3500);   // أقل من الاستلام
inv('INV-M3', 4000, null);   // بلا نقلة ⇒ بيانات ناقصة

const ops = { id: 1, role: 'operations', username: 'qa.ops' };
const acc = { id: 2, role: 'accountant', username: 'qa.acc' };
const supplier = { id: 5, role: 'portal', party: 'SP-M1', username: 'spm1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: ops, res: {}, body: null, url: new URL('http://x/api/vendor-admin/match') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await M.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  try {
    // PERM
    await expectThrow('المزود مايشوفش المطابقة ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'match'], method: 'GET', u: supplier, url: new URL('http://x/api/vendor-admin/match?invoice=INV-M1') }), 403);
    await expectThrow('المزود مايسجلش استلام ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'match', 'receipt'], method: 'POST', u: supplier, body: { invoice_no: 'INV-M1', received_amount: 4000 } }), 403);
    await expectThrow('فاتورة مش موجودة ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'match', 'receipt'], method: 'POST', body: { invoice_no: 'INV-NOPE', received_amount: 1 } }), 404);
    await expectThrow('استلام بقيمة سالبة ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'match', 'receipt'], method: 'POST', body: { invoice_no: 'INV-M1', received_amount: -5 } }), 400);

    // قبل تسجيل الاستلام: بيانات ناقصة والدفع مقفول
    let r = await call({ p: ['vendor-admin', 'match'], method: 'GET', url: new URL('http://x/api/vendor-admin/match?invoice=INV-M1') });
    ok(r.c.sent.payload.status === M.NODATA && r.c.sent.payload.diffs.some((d) => d.between === 'استلام'), '١) قبل الاستلام ⇒ «ناقصة البيانات» والدفع مقفول', JSON.stringify(r.c.sent.payload.diffs));
    await expectThrow('اعتماد الدفع قبل الاستلام ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'match', 'approve'], method: 'POST', u: acc, body: { invoice_no: 'INV-M1' } }), 400);

    // استلام مطابق ⇒ مطابقة كاملة
    r = await call({ p: ['vendor-admin', 'match', 'receipt'], method: 'POST', body: { invoice_no: 'INV-M1', received_amount: 4000, note: 'استلام مخزن' } });
    ok(r.c.sent.payload.status === M.OKS && r.c.sent.payload.diffs.length === 0, '٢) استلام ٤٠٠٠ = طلب ٤٠٠٠ = فاتورة ٤٠٠٠ ⇒ «مطابقة»', JSON.stringify(r.c.sent.payload));
    r = await call({ p: ['vendor-admin', 'match', 'approve'], method: 'POST', u: acc, body: { invoice_no: 'INV-M1' } });
    ok(r.c.sent.code === 200 && !!r.c.sent.payload.approval, '٣) بعد المطابقة اعتماد الدفع بيمر', JSON.stringify(r.c.sent.payload.approval));
    await expectThrow('اعتماد الدفع للمزود ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'match', 'approve'], method: 'POST', u: supplier, body: { invoice_no: 'INV-M1' } }), 403);

    // فاتورة أقل من الاستلام ⇒ فروقات والدفع مقفول
    await call({ p: ['vendor-admin', 'match', 'receipt'], method: 'POST', body: { invoice_no: 'INV-M2', received_amount: 4000 } });
    r = await call({ p: ['vendor-admin', 'match'], method: 'GET', url: new URL('http://x/api/vendor-admin/match?invoice=INV-M2') });
    ok(r.c.sent.payload.status === M.DIFF && r.c.sent.payload.diffs.some((d) => d.between === 'فاتورة ↔ استلام' && d.delta === -500), '٤) فاتورة ٣٥٠٠ واستلام ٤٠٠٠ ⇒ فروقات بفرق ٥٠٠', JSON.stringify(r.c.sent.payload.diffs));
    await expectThrow('الدفع مقفول على فاتورة بأقل من الاستلام ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'match', 'approve'], method: 'POST', u: acc, body: { invoice_no: 'INV-M2' } }), 400);

    // فاتورة بلا نقلة ⇒ ناقصة البيانات
    await call({ p: ['vendor-admin', 'match', 'receipt'], method: 'POST', body: { invoice_no: 'INV-M3', received_amount: 4000 } });
    r = await call({ p: ['vendor-admin', 'match'], method: 'GET', url: new URL('http://x/api/vendor-admin/match?invoice=INV-M3') });
    ok(r.c.sent.payload.status === M.NODATA, '٥) فاتورة بلا نقلة ⇒ «ناقصة البيانات»', r.c.sent.payload.status);

    // التقرير
    r = await call({ p: ['vendor-admin', 'match', 'report'], method: 'GET', u: acc });
    const t = r.c.sent.payload.totals;
    ok(r.c.sent.code === 200 && t.invoices === 3 && t.matched === 1 && t.diffs === 1 && t.missing === 1 && t.approved === 1, '٦) تقرير الفروقات: ٣ فواتير · ١ مطابقة · ١ فروقات · ١ ناقصة · ١ معتمد', JSON.stringify(t));
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-INVOICE-3WAY-MATCH pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
