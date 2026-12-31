'use strict';
// ============================================================================
// P40 · VENDOR-MONTH-END-SETTLEMENT — قفل رصيد آخر الشهر + قيد محاسبي + كشف حساب + إشعار
// التيست بينادي الكود الحقيقي (vendorsettle.js + gl.js).
//   node test/VENDOR-MONTH-END-SETTLEMENT.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vsettle');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VS = require(path.join(ROOT, 'vendorsettle'));
const GL = require(path.join(ROOT, 'gl'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
const now = () => D.now();

ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-S1', 'مزود تسوية', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'sps1', 'portal', 'SP-S1', 1, 'مزود تسوية');
const inv = (no, total, status, date) => ins("INSERT INTO invoices(invoice_no,party_code,issue_date,total,status,created_at) VALUES(?,?,?,?,?,?)", no, 'SP-S1', date || '2026-12-10', total, status, now());
inv('INV-S1', 5000, 'مفتوحة');
inv('INV-S2', 3000, 'مستحقة');
inv('INV-S3', 4000, 'مدفوعة');       // مدفوعة ⇒ مستثناة
inv('INV-S4', 9000, 'مفتوحة', '2026-11-10');   // شهر تاني ⇒ مستثناة من تسوية ديسمبر

const accountant = { id: 2, role: 'accountant', username: 'qa.acc' };
const supplier = { id: 5, role: 'portal', party: 'SP-S1', username: 'sps1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: accountant, res: {}, body: null, url: new URL('http://x/api/vendor-admin/settlements') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VS.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  try {
    // كشف الحساب قبل القفل
    let r = await call({ p: ['vendor-admin', 'settlements'], method: 'GET', url: new URL('http://x/api/vendor-admin/settlements?party=SP-S1&period=2026-12') });
    ok(r.c.sent.code === 200 && r.c.sent.payload.invoices_count === 2 && r.c.sent.payload.open_total === 8000, '١) كشف ديسمبر: فاتورتين مفتوحتين بـ٨٠٠٠ (المدفوعة ونوفمبر مستثنيين)', JSON.stringify(r.c.sent.payload.totals));
    ok(r.c.sent.payload.status === VS.OPEN, '٢) الفترة مفتوحة قبل القفل', r.c.sent.payload.status);

    // الصلاحية
    await expectThrow('المزود مايقفلش حسابه ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'settlements', 'close'], method: 'POST', u: supplier, body: { party: 'SP-S1', period: '2026-12' } }), 403);
    await expectThrow('فترة غلط ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'settlements', 'close'], method: 'POST', body: { party: 'SP-S1', period: '12-2026' } }), 400);
    await expectThrow('مزود مش موجود ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'settlements', 'close'], method: 'POST', body: { party: 'SP-NOPE', period: '2026-12' } }), 404);

    // القفل + القيد
    const glBefore = D.db.prepare('SELECT COUNT(*) AS c FROM gl_entries').get().c;
    r = await call({ p: ['vendor-admin', 'settlements', 'close'], method: 'POST', body: { party: 'SP-S1', period: '2026-12', note: 'إقفال ديسمبر' } });
    const st = r.c.sent.payload.settlement;
    ok(r.c.sent.code === 200 && st && st.amount === 8000 && st.status === VS.CLOSED, '٣) القفل سجّل تسوية ٨٠٠٠ على فاتورتين', JSON.stringify(st && { a: st.amount, n: st.invoices_count }));
    ok(D.db.prepare('SELECT COUNT(*) AS c FROM gl_entries').get().c === glBefore + 1, '٤) اتولّد قيد محاسبي واحد', '');
    const gl = D.db.prepare('SELECT * FROM gl_entries WHERE id=?').get(st.gl_entry_id);
    const lines = D.db.prepare('SELECT account_code,debit,credit FROM gl_lines WHERE entry_id=? ORDER BY seq').all(st.gl_entry_id);
    const dr = lines.reduce((a, l) => a + l.debit, 0), cr = lines.reduce((a, l) => a + l.credit, 0);
    ok(!!gl && dr === 8000 && cr === 8000, '٥) القيد متوازن ٨٠٠٠/٨٠٠٠', JSON.stringify({ dr, cr }));
    ok(lines.some((l) => l.account_code === VS.ACC_PAYABLE && l.debit === 8000) && lines.some((l) => l.account_code === VS.ACC_SETTLE && l.credit === 8000), '٦) القيد على ١١١٠ الموردين مدين و١١٢٠ موردين تحت التسوية دائن', JSON.stringify(lines));
    ok(gl.period === '2026-12' && st.gl_entry_no === gl.no, '٧) القيد مربوط بفترة الشهر', JSON.stringify({ p: gl.period, no: gl.no }));

    // idempotent
    const glMid = D.db.prepare('SELECT COUNT(*) AS c FROM gl_entries').get().c;
    r = await call({ p: ['vendor-admin', 'settlements', 'close'], method: 'POST', body: { party: 'SP-S1', period: '2026-12' } });
    ok(r.c.sent.payload.already === true, '٨) تشغيل تاني بيرجّع «already»', JSON.stringify(r.c.sent.payload.already));
    ok(D.db.prepare('SELECT COUNT(*) AS c FROM gl_entries').get().c === glMid, '٩) مفيش قيد مكرر بعد التشغيل التاني', '');
    ok(D.db.prepare('SELECT COUNT(*) AS c FROM vendor_settlements WHERE party=? AND period=?').get('SP-S1', '2026-12').c === 1, '١٠) صف تسوية واحد بس', '');

    // الإشعار
    const n = D.db.prepare("SELECT title FROM notifications WHERE user_id=(SELECT id FROM users WHERE username='sps1') ORDER BY id DESC LIMIT 1").get();
    ok(!!n && /كشف حساب/.test(String(n.title || '')), '١١) إشعار الكشف وصل للمزود', JSON.stringify(n));

    // كشف الحساب بعد القفل + التقرير
    r = await call({ p: ['vendor-admin', 'settlements'], method: 'GET', url: new URL('http://x/api/vendor-admin/settlements?party=SP-S1&period=2026-12') });
    ok(r.c.sent.payload.status === VS.CLOSED && r.c.sent.payload.settlement.amount === 8000, '١٢) كشف الحساب بعد القفل بيوري التسوية', '');
    r = await call({ p: ['vendor-admin', 'settlements'], method: 'GET' });
    ok(r.c.sent.code === 200 && r.c.sent.payload.totals.count === 1 && r.c.sent.payload.totals.amount_sum === 8000, '١٣) تقرير التسويات فيه صف واحد بـ٨٠٠٠', JSON.stringify(r.c.sent.payload.totals));
    await expectThrow('تقرير التسويات للمزود ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'settlements'], method: 'GET', u: supplier }), 403);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-MONTH-END-SETTLEMENT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
