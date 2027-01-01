'use strict';
// ============================================================================
// P40 · UJ-GAP-04 — مسار قراءة فواتير المزود (معزول بالطرف، قراءة بس)
//   ١) مزود A بيشوف فواتيره هو بس · ٢) مزود B مش شايف فاتورة A · ٣) الموظف بيقدر يقرا بطرف محدّد
//   ٤) المزود ما يقدرش يقرا فواتير مزود تاني حتى لو بعت party في الـquery
//   ٥) فلتر الحالة · ٦) غير المسجّل ⇒ ٤٠٣ · ٧) مفيش مسار كتابة في القراءة (POST على /mine مش بيتنفّذ)
//   node test/VENDOR-INVOICES-READ-ISOLATED.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vinv');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const VI = require(path.join(ROOT, 'vendorinvoice'));
const VPORT = require(path.join(ROOT, 'vendorportal'));

D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-I1','مزود فواتير ١','مورد','نشط','معتمد')").run();
D.db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-I2','مزود فواتير ٢','مورد','نشط','معتمد')").run();
const insInv = (no, party, total, status) => D.db.prepare('INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,created_at) VALUES(?,?,?,?,?,?,?)').run(no, party, party, '2026-12-30', total, status, D.now());
insInv('INV-A1', 'SP-I1', 1000, 'مفتوحة');
insInv('INV-A2', 'SP-I1', 500, 'مرفوضة');
insInv('INV-B1', 'SP-I2', 7000, 'مفتوحة');

const A = { id: 21, role: 'portal', party: 'SP-I1', username: 'spi1' };
const B = { id: 22, role: 'portal', party: 'SP-I2', username: 'spi2' };
const staff = { id: 1, role: 'accountant', username: 'qa.acc' };
const q = (s) => new URL('http://x/api/vendor-admin/invoices/mine' + (s || '')).searchParams;
const status = (fn) => { try { fn(); return 200; } catch (e) { return e.status; } };

// ٩ و١٠) الفحص الحقيقي عبر السيرفر نفسه: بوابة الصلاحيات العامة لازم تسمح بـ portal/vendor
//        وتمنع vendor-admin — عشان مايتكررش VENDOR-SELF-ACCESS (مسار موجود ومحدش بيوصله).
const PW = 'Abc12345';
const { salt, hash } = D.hashPw(PW);
D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run('spi1', 'portal', 'spi1', salt, hash, 'SP-I1');
D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified,party) VALUES(?,?,1,?,?,?,1,?)').run('spi2', 'portal', 'spi2', salt, hash, 'SP-I2');
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (pp2, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);
const cookieOf = (r) => { const sc = r.headers && (r.headers['Set-Cookie'] || r.headers['set-cookie']); const a = Array.isArray(sc) ? sc : (sc ? [sc] : []); return a.map((x) => String(x).split(';')[0]).join('; '); };

(async () => {
  try {
    const a = VI.mine(A, q());
    ok(a.count === 2 && a.rows.every((r) => r.party_code === 'SP-I1'), '١) مزود A بيشوف فواتيره هو بس', JSON.stringify(a.rows.map((r) => r.invoice_no)));
    const b = VI.mine(B, q());
    ok(b.count === 1 && b.rows[0].invoice_no === 'INV-B1', '٢) مزود B مش شايف فاتورة A', JSON.stringify(b.rows.map((r) => r.invoice_no)));
    const s = VI.mine(staff, q('?party=SP-I2'));
    ok(s.count === 1 && s.rows[0].party_code === 'SP-I2', '٣) الموظف بيقرا بطرف محدّد', JSON.stringify(s.rows.map((r) => r.invoice_no)));
    const spoof = VI.mine(A, q('?party=SP-I2'));
    ok(spoof.count === 2 && spoof.rows.every((r) => r.party_code === 'SP-I1'), '٤) مزود A ما يقدرش يقرا فواتير مزود تاني حتى لو بعت party', JSON.stringify(spoof.rows.map((r) => r.party_code)));
    const rej = VI.mine(A, q('?status=' + encodeURIComponent('مرفوضة')));
    ok(rej.count === 1 && rej.rows[0].invoice_no === 'INV-A2', '٥) فلتر الحالة', JSON.stringify(rej.rows.map((r) => r.invoice_no)));
    ok(status(() => VI.mine(null, q())) === 403, '٦) غير المسجّل ⇒ ٤٠٣');
    const before = D.db.prepare('SELECT COUNT(*) c FROM invoices').get().c;
    const ctx = { p: ['vendor-admin', 'invoices', 'mine'], method: 'POST', u: A, res: {}, url: new URL('http://x/api/vendor-admin/invoices/mine'), readBody: async () => ({ total: 1 }), send: () => { } };
    let handled = true; try { handled = await VI.route(ctx); } catch (e) { handled = 'threw'; }
    ok(D.db.prepare('SELECT COUNT(*) c FROM invoices').get().c === before, '٧) POST على /mine مابيكتبش فاتورة (قراءة بس)', String(handled));
    // ٨) المسار اللي المزود بيوصله فعلًا: /api/portal/vendor/invoices (بوابة الصلاحيات العامة
    //    بتمنع portal على vendor-admin/*، فالمسار لازم يبقى تحت portal/vendor)
    const pctx = { p: ['portal', 'vendor', 'invoices'], method: 'GET', u: A, res: {}, url: new URL('http://x/api/portal/vendor/invoices'), readBody: async () => ({}), send: (r, c, pl) => { pctx.sent = pl; } };
    const handledP = await VPORT.route(pctx);
    ok(handledP === true && pctx.sent && pctx.sent.count === 2 && pctx.sent.rows.every((r) => r.party_code === 'SP-I1'), '٨) المزود بيقرا فواتيره من /api/portal/vendor/invoices', JSON.stringify(pctx.sent && pctx.sent.rows && pctx.sent.rows.map((r) => r.invoice_no)));

    await new Promise((res) => server.listen(0, '127.0.0.1', res));
    const ckA = cookieOf(await call('POST', '/api/login', { body: { username: 'spi1', password: PW } }));
    const viaPortal = await call('GET', '/api/portal/vendor/invoices', { cookie: ckA });
    const body9 = typeof viaPortal.body === 'string' ? (() => { try { return JSON.parse(viaPortal.body); } catch (e) { return {}; } })() : (viaPortal.body || {});
    const rows9 = body9.rows || [];
    ok(viaPortal.status === 200 && rows9.length === 2 && rows9.every((r) => r.party_code === 'SP-I1'), '٩) السيرفر الحقيقي: /api/portal/vendor/invoices بيرجّع فواتير المزود نفسه', viaPortal.status + ' ' + JSON.stringify(rows9.map((r) => r.invoice_no)));
    const viaAdmin = await call('GET', '/api/vendor-admin/invoices/mine', { cookie: ckA });
    ok(viaAdmin.status === 403, '١٠) ونفس المزود على vendor-admin ممنوع (٤٠٣) — المسار الصح هو البوابة', String(viaAdmin.status));
    try { server.close(); } catch (e) { }
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e)); }
  console.log('RESULT VENDOR-INVOICES-READ-ISOLATED pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
