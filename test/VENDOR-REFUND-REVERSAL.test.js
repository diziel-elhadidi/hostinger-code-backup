'use strict';
// ============================================================================
// P40 · VENDOR-REFUND-REVERSAL — عكس قيد/استرداد على حساب مزود (API + PERM + JOURNAL + REPORT + TEST)
// التيست بينادي الكود الحقيقي (vendorrefund.js + gl.js).
//   node test/VENDOR-REFUND-REVERSAL.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vrefund');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VR = require(path.join(ROOT, 'vendorrefund'));
const GL = require(path.join(ROOT, 'gl'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-F1', 'مزود استرداد', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)", 'spf1', 'portal', 'SP-F1', 1, 'مزود استرداد');

const maker = { id: 2, role: 'accountant', username: 'qa.acc' };
const other = { id: 3, role: 'accountant', username: 'qa.acc2' };
const supplier = { id: 5, role: 'portal', party: 'SP-F1', username: 'spf1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: other, res: {}, body: null, url: new URL('http://x/api/vendor-admin/refunds') }, o);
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
    // قيد مرحّل عمله qa.acc
    const je = GL.create({ entry_date: '2026-12-15', memo: 'مستحق مزود', ref: 'INV-F1', lines: [
      { account_code: '1120', party_code: 'SP-F1', debit: 4000, credit: 0, note: 'مستحق' },
      { account_code: '1110', party_code: 'SP-F1', debit: 0, credit: 4000, note: 'دائن' },
    ] }, maker);
    D.db.prepare("UPDATE gl_entries SET status='posted' WHERE id=?").run(je.id);

    // PERM
    await expectThrow('المزود مايعملش عكس ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'refunds', 'reverse'], method: 'POST', u: supplier, body: { entry_id: je.id, reason: 'سبب كافي' } }), 403);
    await expectThrow('اللي عمل القيد مايعكسوش بنفسه ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'refunds', 'reverse'], method: 'POST', u: maker, body: { entry_id: je.id, reason: 'سبب كافي' } }), 403);
    await expectThrow('عكس بلا سبب ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'refunds', 'reverse'], method: 'POST', u: other, body: { entry_id: je.id, reason: 'خ' } }), 400);
    await expectThrow('قيد مش موجود ⇒ ٤٠٤', () => call({ p: ['vendor-admin', 'refunds', 'reverse'], method: 'POST', u: other, body: { entry_id: 999999, reason: 'سبب كافي' } }), 404);

    // العكس
    let r = await call({ p: ['vendor-admin', 'refunds', 'reverse'], method: 'POST', u: other, body: { entry_id: je.id, reason: 'مبلغ مش مستحق' } });
    ok(r.c.sent.code === 200 && !!r.c.sent.payload.reversal_no, '١) عكس القيد بحساب تاني ⇒ ٢٠٠ برقم قيد عكسي', JSON.stringify(r.c.sent.payload));
    const rev = D.db.prepare('SELECT * FROM gl_entries WHERE reversal_of=?').get(je.id);
    ok(!!rev && rev.status === 'posted' && rev.total === 4000, '٢) القيد العكسي مرحّل ومربوط بالأصل بنفس المبلغ', JSON.stringify(rev && { s: rev.status, t: rev.total }));
    ok(D.db.prepare('SELECT status FROM gl_entries WHERE id=?').get(je.id).status === 'reversed', '٣) الأصل بقى «reversed»', '');
    ok(r.c.sent.payload.party === 'SP-F1', '٤) العكس مسجل على حساب المزود الصح', JSON.stringify(r.c.sent.payload.party));

    // مفيش عكس مرتين
    await expectThrow('عكس تاني لنفس القيد ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'refunds', 'reverse'], method: 'POST', u: other, body: { entry_id: je.id, reason: 'تاني' } }), 400);
    ok(D.db.prepare('SELECT COUNT(*) AS c FROM gl_entries WHERE reversal_of=?').get(je.id).c === 1, '٥) قيد عكسي واحد بس', '');

    // استرداد نقدي
    await expectThrow('استرداد بمبلغ صفر ⇒ ٤٠٠', () => call({ p: ['vendor-admin', 'refunds', 'refund'], method: 'POST', u: other, body: { party: 'SP-F1', amount: 0, reason: 'سبب كافي' } }), 400);
    r = await call({ p: ['vendor-admin', 'refunds', 'refund'], method: 'POST', u: other, body: { party: 'SP-F1', amount: 1500, reason: 'دفعة زيادة' } });
    ok(r.c.sent.code === 200 && r.c.sent.payload.amount === 1500, '٦) استرداد ١٥٠٠ ⇒ ٢٠٠ برقم قيد', JSON.stringify(r.c.sent.payload));
    const refJe = D.db.prepare('SELECT * FROM gl_entries WHERE id=(SELECT entry_id FROM vendor_refunds WHERE kind=?) ORDER BY id DESC LIMIT 1').get(VR.KIND_REFUND);
    const lines = D.db.prepare('SELECT account_code,debit,credit FROM gl_lines WHERE entry_id=?').all(refJe.id);
    ok(lines.some((l) => l.account_code === '1010' && l.debit === 1500) && lines.some((l) => l.account_code === '1110' && l.credit === 1500), '٧) قيد الاسترداد: نقدية مدين ١٥٠٠ / مستحق المزود دائن ١٥٠٠', JSON.stringify(lines));

    // الإشعار + التقرير
    const n = D.db.prepare("SELECT title FROM notifications WHERE user_id=(SELECT id FROM users WHERE username='spf1') ORDER BY id DESC LIMIT 1").get();
    ok(!!n && /استرداد/.test(String(n.title || '')), '٨) إشعار الاسترداد وصل للمزود', JSON.stringify(n));
    r = await call({ p: ['vendor-admin', 'refunds'], method: 'GET', u: other });
    const t = r.c.sent.payload.totals;
    ok(r.c.sent.code === 200 && t.reversals === 1 && t.refunds === 1 && t.refund_sum === 1500, '٩) تقرير الاستردادات والعكوس صح', JSON.stringify(t));
    await expectThrow('التقرير للمزود ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'refunds'], method: 'GET', u: supplier }), 403);
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('RESULT VENDOR-REFUND-REVERSAL pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
